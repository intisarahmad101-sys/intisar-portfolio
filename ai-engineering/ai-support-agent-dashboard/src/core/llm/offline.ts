import type { ChatMessage, LLMProvider, LLMRequest, LLMResponse, ToolCall } from './provider.js';

/**
 * Deterministic, rule-based stand-in for an LLM. Same input, same output, no network.
 * It speaks the same protocol as the real providers (tool calls in, tool results back),
 * so the agent loop, tools, approvals and dashboard are exercised exactly as in production.
 */
export const FAQ_MATCH_THRESHOLD = 0.5;

const ORDER_ID = /\b(?:ord(?:er)?)[\s#:-]*(\d{4,6})\b/i;
const HUMAN = /\b(human|real person|a person|representative|someone real|speak to|talk to|manager|supervisor)\b/i;
const UPSET = /\b(ridiculous|unacceptable|furious|lawyer|terrible|worst|scam|disgusting)\b/i;
const REFUND = /\b(refund|money back|reimburse|chargeback|return (?:it|this|them|my))\b/i;
const ORDER = /\b(where|status|track|tracking|shipped|shipping status|delivery|delivered|arrive|arrived|order)\b/i;
const THANKS = /^\s*(thanks|thank you|thx|cheers|perfect|great|that'?s all|all good|solved)\b/i;
const GREETING = /^\s*(hi|hello|hey|good (morning|afternoon|evening))[\s!.,]*$/i;

export function extractOrderId(text: string): string | null {
  const m = text.match(ORDER_ID);
  return m ? `ORD-${m[1]}` : null;
}

function lastOrderIdInHistory(messages: ChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const id = extractOrderId(m.content);
    if (id) return id;
  }
  return null;
}

const money = (n: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'recently';

export class OfflineProvider implements LLMProvider {
  readonly name = 'offline';

  private turn = 0;

  async complete(req: LLMRequest): Promise<LLMResponse> {
    this.turn = req.messages.length;
    const last = req.messages[req.messages.length - 1];
    if (!last) return this.say('Hi! How can I help?');
    if (last.role === 'tool') return this.afterTool(last.name, safeJson(last.content), req.messages);
    if (last.role !== 'user') return this.say('Is there anything else I can help with?');
    return this.onUser(last.content, req);
  }

  private say(content: string): LLMResponse {
    return { content, toolCalls: [] };
  }

  private call(name: string, args: Record<string, unknown>): LLMResponse {
    const toolCall: ToolCall = { id: `call_${this.turn}_${name}`, name, arguments: args };
    return { content: '', toolCalls: [toolCall] };
  }

  private onUser(text: string, req: LLMRequest): LLMResponse {
    const first = req.hints?.customerName?.split(' ')[0];
    if (GREETING.test(text)) {
      return this.say(`Hi${first ? ` ${first}` : ''}! I can check an order, start a refund or answer questions about shipping, returns and your account. What do you need?`);
    }
    if (THANKS.test(text) && !extractOrderId(text) && !REFUND.test(text)) {
      return this.say(`You're welcome${first ? `, ${first}` : ''}! I'll close this conversation now. Message us any time if something else comes up.`);
    }
    if (HUMAN.test(text)) return this.call('handoff_to_human', { reason: 'Customer asked for a person' });
    if (UPSET.test(text)) return this.call('handoff_to_human', { reason: 'Customer is upset' });

    const orderId = extractOrderId(text);
    if (REFUND.test(text)) {
      const id = orderId ?? lastOrderIdInHistory(req.messages.slice(0, -1));
      if (!id) return this.say('I can help with that. What is the order number? It starts with ORD and is in your confirmation email.');
      return this.call('request_refund', { order_id: id, reason: text.slice(0, 240) });
    }
    if (orderId || ORDER.test(text)) return this.call('lookup_order', orderId ? { order_id: orderId } : {});
    return this.call('search_faq', { query: text.slice(0, 300) });
  }

  private afterTool(name: string, result: any, messages: ChatMessage[]): LLMResponse {
    if (result?.error) {
      return this.call('handoff_to_human', { reason: `Tool ${name} failed` });
    }
    switch (name) {
      case 'lookup_order':
        return this.say(describeOrderResult(result));
      case 'request_refund':
        if (result.created) {
          return this.say(
            `I've sent a refund request for ${money(result.amount, result.currency)} on ${result.orderId} to our team for approval. ` +
              `You'll get a confirmation here as soon as it's approved, usually within one business day.`,
          );
        }
        return this.say(`I can't start a refund for ${result.orderId ?? 'that order'}: ${result.reason} If you think this is wrong, ask for a person and I'll pass it to the team.`);
      case 'search_faq': {
        const top = result.results?.[0];
        if (top && top.score >= FAQ_MATCH_THRESHOLD) return this.say(`${top.answer}\n\nDid that answer your question?`);
        const alreadyHandedOff = messages.some((m) => m.role === 'tool' && m.name === 'handoff_to_human');
        if (alreadyHandedOff) return this.say('A member of our team will follow up on this.');
        return this.call('handoff_to_human', { reason: 'No answer in the knowledge base' });
      }
      case 'handoff_to_human':
        return this.say("I've passed this to a member of our support team. They'll reply in this conversation, usually within 2 business hours.");
      default:
        return this.say('Done. Is there anything else I can help with?');
    }
  }
}

function describeOrderResult(result: any): string {
  if (Array.isArray(result.orders)) {
    if (!result.orders.length) return "I couldn't find any orders under your email address. Could you share the order number from your confirmation email?";
    const list = result.orders.map((o: any) => `${o.id} (${o.status}, placed ${day(o.placedAt)})`).join(', ');
    return `I can see these recent orders on your account: ${list}. Which one would you like me to check?`;
  }
  if (!result.found) return `I couldn't find ${result.orderId ?? 'that order'} on your account. Please double-check the number; it starts with ORD.`;
  const o = result.order;
  switch (o.status) {
    case 'delivered':
      return `${o.id} was delivered on ${day(o.deliveredAt)} by ${o.carrier}. If anything is missing or damaged, tell me and I can start a refund.`;
    case 'shipped':
      return `${o.id} shipped on ${day(o.shippedAt)} with ${o.carrier} (tracking ${o.trackingNumber}). It usually arrives within 2-4 business days of shipping.`;
    case 'processing':
      return `${o.id} is being prepared and should ship within 1-2 business days. You'll get tracking by email when it leaves the warehouse.`;
    default:
      return `${o.id} was cancelled on our side and any payment was released to your card.`;
  }
}

function safeJson(s: string): any {
  try {
    return JSON.parse(s);
  } catch {
    return { error: 'unreadable tool result' };
  }
}
