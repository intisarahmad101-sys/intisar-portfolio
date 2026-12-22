import { SupportStore } from '../../src/core/store';
import { FAQS } from '../../src/core/seed';
import type { Order } from '../../src/core/types';

export const NOW = '2026-12-01T12:00:00.000Z';
export const daysAgo = (n: number) => new Date(Date.parse(NOW) - n * 86_400_000).toISOString();

export const ANA = { id: 'cus_a', name: 'Ana Ortiz', email: 'ana@example.com' };
export const BEN = { id: 'cus_b', name: 'Ben Cole', email: 'ben@example.com' };

const order = (id: string, email: string, status: Order['status'], deliveredDaysAgo: number | null, total = 100): Order => ({
  id,
  customerEmail: email,
  status,
  items: [{ sku: 'X', name: 'Ceramic table lamp', qty: 1, price: total }],
  total,
  currency: 'USD',
  placedAt: daysAgo((deliveredDaysAgo ?? 0) + 4),
  shippedAt: status === 'shipped' || status === 'delivered' ? daysAgo((deliveredDaysAgo ?? 1) + 3) : undefined,
  deliveredAt: status === 'delivered' && deliveredDaysAgo !== null ? daysAgo(deliveredDaysAgo) : undefined,
  carrier: 'UPS',
  trackingNumber: '1Z123',
  refunded: 0,
});

/** Small hand-made store: Ana has one order in each state, Ben has one delivered order. */
export function makeStore() {
  return new SupportStore({
    customers: [ANA, BEN],
    orders: [
      order('ORD-2001', ANA.email, 'delivered', 5, 120),
      order('ORD-2002', ANA.email, 'delivered', 45, 80),
      order('ORD-2003', ANA.email, 'processing', null, 50),
      order('ORD-2004', ANA.email, 'cancelled', null, 30),
      order('ORD-2005', ANA.email, 'shipped', null, 60),
      order('ORD-3001', BEN.email, 'delivered', 2, 200),
    ],
    faqs: FAQS,
    conversations: [],
    refunds: [],
  });
}
