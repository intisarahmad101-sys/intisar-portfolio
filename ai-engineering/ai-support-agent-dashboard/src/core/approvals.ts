import type { SupportStore } from './store.js';
import type { RefundRequest, User } from './types.js';

export class ForbiddenError extends Error {}

const money = (n: number, c: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: c }).format(n);

/**
 * The human half of the refund flow. Only supervisors decide; the decision is written to the
 * conversation so the customer sees it, and an approval updates the order's refunded total.
 */
export function decideRefund(
  store: SupportStore,
  user: User,
  refundId: string,
  decision: 'approve' | 'reject',
  at: string,
  note?: string,
): RefundRequest {
  if (user.role !== 'supervisor') throw new ForbiddenError('Only supervisors can approve or reject refunds');
  const refund = store.decideRefund(refundId, decision === 'approve', user.name, at, note?.trim() || undefined);
  const conv = store.conversations.find((c) => c.id === refund.conversationId);
  if (conv) {
    const text =
      decision === 'approve'
        ? `Good news: your refund of ${money(refund.amount, refund.currency)} for ${refund.orderId} has been approved. It will reach your original payment method within 5-10 business days.`
        : `We've reviewed your refund request for ${refund.orderId} and can't approve it this time.${refund.note ? ` ${refund.note}` : ''} Reply here if you'd like to discuss it.`;
    store.addMessage(conv, { role: 'human', content: text, at });
    conv.resolvedBy = decision === 'approve' ? 'agent' : 'human';
    store.setStatus(conv, 'resolved', at);
  }
  return refund;
}
