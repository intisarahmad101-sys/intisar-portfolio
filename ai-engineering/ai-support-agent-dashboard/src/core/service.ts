import { runAgentTurn, type TurnResult } from './agent.js';
import { decideRefund } from './approvals.js';
import type { LLMProvider } from './llm/provider.js';
import { computeMetrics, type Metrics } from './metrics.js';
import { NotFoundError, type SupportStore } from './store.js';
import type { Channel, Conversation, ConversationStatus, ConversationSummary, Customer, RefundRequest, RefundStatus, User } from './types.js';

export class ValidationError extends Error {}

export interface RefundView extends RefundRequest {
  customerName: string;
  orderTotal: number;
  orderItems: string[];
  orderStatus: string;
}

/**
 * Application service used by both the HTTP API and the in-browser demo, so the two can't drift apart.
 */
export class SupportService {
  constructor(
    readonly store: SupportStore,
    readonly provider: LLMProvider,
    private readonly clock: () => string = () => new Date().toISOString(),
  ) {}

  metrics(days = 14): Metrics {
    if (![7, 14, 28].includes(days)) throw new ValidationError('days must be 7, 14 or 28');
    return computeMetrics(this.store.conversations, this.store.refunds, this.clock(), days);
  }

  listConversations(filter: { status?: string; q?: string } = {}): ConversationSummary[] {
    const statuses: ConversationStatus[] = ['open', 'pending_approval', 'handoff', 'resolved'];
    if (filter.status && !statuses.includes(filter.status as ConversationStatus)) throw new ValidationError('Unknown status');
    const q = filter.q?.trim().toLowerCase();
    return this.store
      .summaries()
      .filter((c) => !filter.status || c.status === filter.status)
      .filter((c) => !q || [c.id, c.subject, c.customer.name, c.customer.email, c.lastMessage].some((v) => v.toLowerCase().includes(q)));
  }

  conversation(id: string): Conversation {
    return this.store.conversation(id);
  }

  customers(): Customer[] {
    return this.store.customers;
  }

  async startConversation(input: { customerEmail: string; channel?: Channel; message: string }): Promise<{ conversation: Conversation; turn: TurnResult }> {
    const customer = this.store.customerByEmail(input.customerEmail ?? '');
    if (!customer) throw new ValidationError('Unknown customer');
    const message = (input.message ?? '').trim();
    if (!message) throw new ValidationError('Message is required');
    const channel = input.channel ?? 'chat';
    if (!['chat', 'email', 'whatsapp'].includes(channel)) throw new ValidationError('Unknown channel');
    const conversation = this.store.createConversation(customer, channel, message.slice(0, 80), this.clock());
    const turn = await runAgentTurn({ store: this.store, provider: this.provider, conversation, text: message, clock: this.clock });
    return { conversation, turn };
  }

  async sendMessage(id: string, text: string): Promise<{ conversation: Conversation; turn: TurnResult }> {
    const conversation = this.store.conversation(id);
    if (!(text ?? '').trim()) throw new ValidationError('Message is required');
    const turn = await runAgentTurn({ store: this.store, provider: this.provider, conversation, text, clock: this.clock });
    return { conversation, turn };
  }

  reply(id: string, user: User, text: string): Conversation {
    const conversation = this.store.conversation(id);
    if (!(text ?? '').trim()) throw new ValidationError('Reply is required');
    this.store.addMessage(conversation, { role: 'human', content: `${text.trim().slice(0, 4000)}\n— ${user.name}`, at: this.clock() });
    return conversation;
  }

  resolve(id: string): Conversation {
    const conversation = this.store.conversation(id);
    conversation.resolvedBy = conversation.handoffReason ? 'human' : 'agent';
    this.store.setStatus(conversation, 'resolved', this.clock());
    return conversation;
  }

  refunds(status?: string): RefundView[] {
    if (status && !['pending', 'approved', 'rejected'].includes(status)) throw new ValidationError('Unknown status');
    return this.store.refunds
      .filter((r) => !status || r.status === (status as RefundStatus))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      .map((r) => {
        const order = this.store.order(r.orderId);
        if (!order) throw new NotFoundError(`Order ${r.orderId} not found`);
        return {
          ...r,
          customerName: this.store.customerByEmail(r.customerEmail)?.name ?? r.customerEmail,
          orderTotal: order.total,
          orderItems: order.items.map((i) => `${i.qty} × ${i.name}`),
          orderStatus: order.status,
        };
      });
  }

  decide(id: string, user: User, decision: string, note?: string): RefundRequest {
    if (decision !== 'approve' && decision !== 'reject') throw new ValidationError('decision must be approve or reject');
    return decideRefund(this.store, user, id, decision, this.clock(), note);
  }
}
