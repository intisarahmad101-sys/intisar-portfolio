import { describe, expect, it } from 'vitest';
import { MAX_STEPS, runAgentTurn, toChatHistory } from '../../src/core/agent';
import { decideRefund, ForbiddenError } from '../../src/core/approvals';
import type { LLMProvider, LLMRequest } from '../../src/core/llm/provider';
import { OfflineProvider } from '../../src/core/llm/offline';
import { ConflictError } from '../../src/core/store';
import { ANA, BEN, makeStore, NOW } from './helpers';

const clock = () => NOW;
const SUPERVISOR = { id: 'u_super', name: 'Priya Shah', email: 's@x.test', role: 'supervisor' as const };
const AGENT = { id: 'u_agent', name: 'Alex Morgan', email: 'a@x.test', role: 'agent' as const };

async function chat(texts: string[], customer = ANA, provider: LLMProvider = new OfflineProvider()) {
  const store = makeStore();
  const conversation = store.createConversation(customer, 'chat', 'test', NOW);
  const turns = [];
  for (const text of texts) turns.push(await runAgentTurn({ store, provider, conversation, text, clock }));
  return { store, conversation, turns };
}

describe('agent turn', () => {
  it('looks up an order with a tool call and answers from the result', async () => {
    const { turns, conversation } = await chat(['Where is ORD-2005?']);
    expect(turns[0].toolCalls.map((c) => c.name)).toEqual(['lookup_order']);
    expect(turns[0].reply).toContain('ORD-2005 shipped');
    expect(turns[0].reply).toContain('1Z123');
    expect(conversation.messages.map((m) => m.role)).toEqual(['customer', 'tool', 'agent']);
    expect(conversation.firstResponseSeconds).toBe(0);
  });

  it('refund flow: request -> pending approval -> supervisor approves -> customer told, order updated', async () => {
    const { store, conversation, turns } = await chat(['Order ORD-2001 arrived cracked, I want a refund']);
    expect(turns[0].status).toBe('pending_approval');
    expect(turns[0].reply).toMatch(/sent a refund request for \$120\.00/);
    expect(turns[0].reply).not.toMatch(/has been (approved|refunded)|refund is done/i);
    const [refund] = store.refunds;
    expect(refund).toMatchObject({ orderId: 'ORD-2001', amount: 120, status: 'pending' });

    expect(() => decideRefund(store, AGENT, refund.id, 'approve', NOW)).toThrow(ForbiddenError);
    decideRefund(store, SUPERVISOR, refund.id, 'approve', NOW);
    expect(store.order('ORD-2001')!.refunded).toBe(120);
    expect(conversation.status).toBe('resolved');
    expect(conversation.resolvedBy).toBe('agent');
    expect(conversation.messages.at(-1)).toMatchObject({ role: 'human' });
    expect(conversation.messages.at(-1)!.content).toContain('approved');
    expect(() => decideRefund(store, SUPERVISOR, refund.id, 'reject', NOW)).toThrow(ConflictError);
  });

  it('rejection is explained to the customer with the note', async () => {
    const { store, conversation } = await chat(['refund for ORD-2001 please, it is broken']);
    decideRefund(store, SUPERVISOR, store.refunds[0].id, 'reject', NOW, 'Photos show wear from use.');
    expect(conversation.messages.at(-1)!.content).toContain('Photos show wear from use.');
    expect(conversation.resolvedBy).toBe('human');
  });

  it('remembers the order from earlier in the conversation when the refund ask comes later', async () => {
    const { turns } = await chat(['Where is ORD-2001?', 'It arrived broken, can I get my money back?']);
    expect(turns[1].toolCalls[0]).toMatchObject({ name: 'request_refund', arguments: { order_id: 'ORD-2001' } });
  });

  it('asks for the order number instead of guessing', async () => {
    const { turns, store } = await chat(['I want a refund']);
    expect(turns[0].toolCalls).toEqual([]);
    expect(turns[0].reply).toContain('order number');
    expect(store.refunds).toEqual([]);
  });

  it('never reveals another customer\'s order', async () => {
    const { turns } = await chat(['Where is ORD-3001?'], ANA);
    expect(turns[0].toolCalls[0].result).toEqual({ found: false, orderId: 'ORD-3001' });
    expect(turns[0].reply).not.toContain('delivered');
    const ben = await chat(['refund ORD-2001 please'], BEN);
    expect(ben.store.refunds).toEqual([]);
  });

  it('answers FAQs from the knowledge base and hands off when there is no answer', async () => {
    const faq = await chat(['How long does shipping take?']);
    expect(faq.turns[0].reply).toContain('1-2 business days');
    expect(faq.conversation.status).toBe('open');

    const unknown = await chat(['Do you have a showroom in Lisbon?']);
    expect(unknown.turns[0].toolCalls.map((c) => c.name)).toEqual(['search_faq', 'handoff_to_human']);
    expect(unknown.conversation.status).toBe('handoff');
    expect(unknown.conversation.handoffReason).toBe('No answer in the knowledge base');
  });

  it('hands off on request and then stays quiet while a person owns the conversation', async () => {
    const { turns, conversation } = await chat(['Can I speak to a real person?', 'Hello?']);
    expect(conversation.handoffReason).toBe('Customer asked for a person');
    expect(turns[1]).toMatchObject({ reply: '', steps: 0, status: 'handoff' });
    expect(conversation.messages.at(-1)).toMatchObject({ role: 'customer', content: 'Hello?' });
  });

  it('marks the conversation resolved when the customer is done', async () => {
    const { conversation } = await chat(['Where is ORD-2005?', 'Thanks!']);
    expect(conversation.status).toBe('resolved');
    expect(conversation.resolvedBy).toBe('agent');
  });

  it('stops after MAX_STEPS tool rounds and hands off instead of looping', async () => {
    const looping: LLMProvider = {
      name: 'looping',
      complete: async () => ({ content: '', toolCalls: [{ id: 'x', name: 'search_faq', arguments: { query: 'shipping' } }] }),
    };
    const { turns, conversation } = await chat(['hi there friend'], ANA, looping);
    expect(turns[0].toolCalls).toHaveLength(MAX_STEPS);
    expect(conversation.status).toBe('handoff');
    expect(conversation.handoffReason).toBe('Agent step limit reached');
  });

  it('hands off politely when the model is down', async () => {
    const broken: LLMProvider = { name: 'broken', complete: async () => Promise.reject(new Error('503')) };
    const { turns, conversation } = await chat(['Where is ORD-2001?'], ANA, broken);
    expect(turns[0].reply).toContain('passed your message to our team');
    expect(conversation.handoffReason).toBe('Model unavailable');
  });

  it('returns tool errors to the model as data (unknown tool, bad arguments)', async () => {
    let call = 0;
    const seen: LLMRequest[] = [];
    const flaky: LLMProvider = {
      name: 'flaky',
      complete: async (req) => {
        seen.push(req);
        call++;
        if (call === 1) return { content: '', toolCalls: [{ id: 'a', name: 'delete_database', arguments: {} }] };
        if (call === 2) return { content: '', toolCalls: [{ id: 'b', name: 'request_refund', arguments: { order_id: 7, reason: 'x' } }] };
        return { content: 'Sorry, let me get someone to help.', toolCalls: [] };
      },
    };
    const { turns } = await chat(['refund'], ANA, flaky);
    expect(turns[0].toolCalls.map((c) => [c.ok, c.result])).toEqual([
      [false, { error: 'Unknown tool "delete_database"' }],
      [false, { error: 'Argument "order_id" must be a string' }],
    ]);
    const history = toChatHistory({ messages: [] } as never);
    expect(history).toEqual([]);
    expect(seen[2].messages.filter((m) => m.role === 'tool')).toHaveLength(2);
  });
});
