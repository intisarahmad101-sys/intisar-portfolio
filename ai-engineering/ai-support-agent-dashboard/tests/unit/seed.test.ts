import { describe, expect, it } from 'vitest';
import { createDemoStore } from '../../src/core/seed';

const DAY = 86_400_000;
// Spread across weekdays, weekends, month and year boundaries so the demo works on any date.
const DATES = ['2026-12-20T10:00:00Z', '2026-12-25T12:00:00Z', '2027-01-03T03:00:00Z', '2027-02-14T22:00:00Z', '2027-06-01T12:00:00Z', '2027-09-11T06:30:00Z'];

describe('demo seed is stable on any date', () => {
  for (const now of DATES) {
    it(`keeps the approval queue and the demo customer usable (${now})`, async () => {
      const store = await createDemoStore({ now });
      const nowMs = Date.parse(now);
      expect(store.refunds.filter((r) => r.status === 'pending').length).toBeGreaterThanOrEqual(2);
      const first = store.customers[0];
      const refundable = store
        .ordersFor(first.email)
        .filter((o) => o.status === 'delivered' && o.deliveredAt && nowMs - Date.parse(o.deliveredAt) < 25 * DAY && o.refunded === 0)
        .filter((o) => !store.refunds.some((r) => r.orderId === o.id));
      expect(refundable.length).toBeGreaterThan(0);
      for (const o of store.ordersFor(first.email)) {
        if (o.status === 'delivered') expect(nowMs - Date.parse(o.deliveredAt!)).toBeLessThan(25 * DAY);
      }
    });
  }
});
