import { describe, expect, it } from 'vitest';
import { FaqIndex } from '../../src/core/faq';
import { FAQS } from '../../src/core/seed';
import { REFUND_WINDOW_DAYS, runTool, toolSpecs } from '../../src/core/tools';
import { ANA, makeStore, NOW } from './helpers';

function ctx() {
  const store = makeStore();
  const conversation = store.createConversation(ANA, 'chat', 't', NOW);
  return { store, conversation, now: NOW };
}

describe('tool schemas', () => {
  it('exposes four tools with JSON-schema parameters', () => {
    expect(toolSpecs.map((t) => t.name)).toEqual(['lookup_order', 'request_refund', 'search_faq', 'handoff_to_human']);
    for (const t of toolSpecs) expect(t.parameters).toMatchObject({ type: 'object', additionalProperties: false });
  });

  it('rejects missing, unexpected and wrongly typed arguments', () => {
    const c = ctx();
    expect(runTool('request_refund', { order_id: 'ORD-2001' }, c).result).toEqual({ error: 'Missing required argument "reason"' });
    expect(runTool('lookup_order', { email: 'x@y.z' }, c).result).toEqual({ error: 'Unexpected argument "email"' });
    expect(runTool('request_refund', { order_id: 'ORD-2001', reason: 'x', amount: '10' }, c).result).toEqual({ error: 'Argument "amount" must be a number' });
  });
});

describe('lookup_order', () => {
  it('lists recent orders newest first when no id is given', () => {
    const { result } = runTool('lookup_order', {}, ctx());
    const ids = (result.orders as { id: string }[]).map((o) => o.id);
    expect(ids).toHaveLength(5);
    expect(ids).not.toContain('ORD-3001');
  });

  it('is case-insensitive and hides internal fields', () => {
    const { result } = runTool('lookup_order', { order_id: 'ord-2001' }, ctx());
    expect(result.found).toBe(true);
    expect(result.order).not.toHaveProperty('customerEmail');
  });
});

describe('request_refund eligibility', () => {
  const ask = (order_id: string, extra: Record<string, unknown> = {}) => {
    const c = ctx();
    return { ...runTool('request_refund', { order_id, reason: 'broken', ...extra }, c), c };
  };

  it.each([
    ['ORD-2002', `outside the ${REFUND_WINDOW_DAYS}-day refund window`],
    ['ORD-2003', "hasn't shipped yet"],
    ['ORD-2004', 'was cancelled'],
    ['ORD-3001', "couldn't find that order"],
    ['ORD-9999', "couldn't find that order"],
  ])('%s is refused: %s', (id, reason) => {
    const { result, c } = ask(id);
    expect(result.created).toBe(false);
    expect(String(result.reason)).toContain(reason);
    expect(c.store.refunds).toHaveLength(0);
  });

  it('creates a pending request for the remaining amount and flags the conversation', () => {
    const { result, c } = ask('ORD-2005');
    expect(result).toMatchObject({ created: true, amount: 60, status: 'pending_approval' });
    expect(c.conversation.status).toBe('pending_approval');
  });

  it('supports partial amounts but never more than is left, and blocks duplicates', () => {
    const c = ctx();
    expect(runTool('request_refund', { order_id: 'ORD-2001', reason: 'x', amount: 500 }, c).result.reason).toContain('120.00 USD');
    expect(runTool('request_refund', { order_id: 'ORD-2001', reason: 'x', amount: 20.555 }, c).result).toMatchObject({ created: true, amount: 20.56 });
    expect(runTool('request_refund', { order_id: 'ORD-2001', reason: 'again' }, c).result.reason).toContain('already a refund request');
  });

  it('refuses once fully refunded', () => {
    const c = ctx();
    c.store.order('ORD-2001')!.refunded = 120;
    expect(runTool('request_refund', { order_id: 'ORD-2001', reason: 'x' }, c).result.reason).toContain('already been fully refunded');
  });
});

describe('FAQ search', () => {
  const idx = new FaqIndex(FAQS);

  it.each([
    ['How long does shipping usually take?', 'faq-shipping-time'],
    ['Is shipping free?', 'faq-shipping-cost'],
    ['Do you ship to Canada?', 'faq-international'],
    ['what payment methods do you take', 'faq-payment'],
    ['my mug arrived broken', 'faq-damaged'],
    ['Is there a warranty on the lamps?', 'faq-warranty'],
  ])('"%s" -> %s', (q, id) => {
    const [top] = idx.search(q);
    expect(top.id).toBe(id);
    expect(top.score).toBeGreaterThanOrEqual(0.5);
  });

  it('returns nothing for unrelated questions', () => {
    expect(idx.search('Are your candles safe for cats?')[0]?.score ?? 0).toBeLessThan(0.5);
    expect(idx.search('???')).toEqual([]);
  });
});
