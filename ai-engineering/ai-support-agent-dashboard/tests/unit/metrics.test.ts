import { describe, expect, it } from 'vitest';
import { computeMetrics } from '../../src/core/metrics';
import { createDemoStore } from '../../src/core/seed';
import type { Conversation, RefundRequest } from '../../src/core/types';
import { ANA, daysAgo, NOW } from './helpers';

const conv = (id: string, createdDaysAgo: number, extra: Partial<Conversation>): Conversation => ({
  id,
  customer: ANA,
  channel: 'chat',
  subject: '',
  status: 'open',
  createdAt: daysAgo(createdDaysAgo),
  updatedAt: daysAgo(createdDaysAgo),
  firstResponseSeconds: null,
  messages: [],
  ...extra,
});

describe('computeMetrics', () => {
  const conversations = [
    conv('a', 1, { status: 'resolved', resolvedBy: 'agent', firstResponseSeconds: 4, csat: 5 }),
    conv('b', 2, { status: 'resolved', resolvedBy: 'agent', firstResponseSeconds: 6, csat: 4 }),
    conv('c', 3, { status: 'resolved', resolvedBy: 'human', handoffReason: 'Customer is upset', firstResponseSeconds: 10, csat: 3 }),
    conv('d', 3, { status: 'handoff', handoffReason: 'Customer asked for a person', firstResponseSeconds: 8 }),
    conv('old1', 10, { status: 'resolved', resolvedBy: 'agent', firstResponseSeconds: 20 }),
    conv('old2', 12, { status: 'handoff', handoffReason: 'Customer is upset' }),
    conv('ancient', 40, { status: 'resolved', resolvedBy: 'agent' }),
  ];
  const refunds: RefundRequest[] = [
    { id: 'r1', conversationId: 'a', orderId: 'O', customerEmail: ANA.email, amount: 50, currency: 'USD', reason: '', status: 'approved', requestedAt: daysAgo(1), decidedAt: daysAgo(1) },
    { id: 'r2', conversationId: 'b', orderId: 'O', customerEmail: ANA.email, amount: 20, currency: 'USD', reason: '', status: 'pending', requestedAt: daysAgo(1) },
  ];

  it('computes rates over the range and compares with the previous range', () => {
    const m = computeMetrics(conversations, refunds, NOW, 7);
    expect(m.kpis.conversations).toEqual({ value: 4, previous: 2 });
    expect(m.kpis.automatedResolutionRate).toEqual({ value: 50, previous: 50 });
    expect(m.kpis.handoffRate).toEqual({ value: 50, previous: 50 });
    expect(m.kpis.medianFirstResponseSeconds.value).toBe(7);
    expect(m.kpis.csat.value).toBe(4);
    expect(m.kpis.refundsApproved.value).toBe(50);
    expect(m.pendingApprovals).toBe(1);
    expect(m.openHandoffs).toBe(2);
    expect(m.handoffReasons).toEqual([
      { reason: 'Customer asked for a person', count: 1 },
      { reason: 'Customer is upset', count: 1 },
    ]);
  });

  it('builds one daily point per day in the range', () => {
    const m = computeMetrics(conversations, refunds, NOW, 7);
    expect(m.daily).toHaveLength(7);
    expect(m.daily.at(-1)!.date).toBe(NOW.slice(0, 10));
    expect(m.daily.reduce((s, d) => s + d.conversations, 0)).toBe(4);
  });

  it('returns nulls instead of NaN for empty data', () => {
    const m = computeMetrics([], [], NOW, 14);
    expect(m.kpis.automatedResolutionRate).toEqual({ value: null, previous: null });
    expect(m.kpis.csat.value).toBeNull();
  });
});

describe('demo seed', () => {
  it('is deterministic for a given seed and clock', async () => {
    const a = await createDemoStore({ now: NOW, seed: 7 });
    const b = await createDemoStore({ now: NOW, seed: 7 });
    expect(JSON.stringify(a.conversations)).toBe(JSON.stringify(b.conversations));
    expect(a.conversations.length).toBeGreaterThan(150);
  });

  it('produces data every dashboard panel can use', async () => {
    const store = await createDemoStore({ now: NOW });
    const m = computeMetrics(store.conversations, store.refunds, NOW, 14);
    expect(m.kpis.automatedResolutionRate.value).toBeGreaterThan(50);
    expect(m.pendingApprovals).toBeGreaterThan(0);
    expect(m.toolUsage.map((t) => t.name).sort()).toEqual(['handoff_to_human', 'lookup_order', 'request_refund', 'search_faq']);
    for (const c of store.conversations) {
      expect(c.messages[0].role).toBe('customer');
      expect(Date.parse(c.updatedAt)).toBeLessThanOrEqual(Date.parse(NOW));
    }
  });
});
