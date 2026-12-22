import type { ToolSpec } from './llm/provider.js';
import type { SupportStore } from './store.js';
import type { Conversation, Order } from './types.js';

export const REFUND_WINDOW_DAYS = 30;

export interface ToolContext {
  store: SupportStore;
  conversation: Conversation;
  now: string;
}

export type ToolResult = Record<string, unknown>;

interface ToolDef {
  spec: ToolSpec;
  run(args: Record<string, unknown>, ctx: ToolContext): ToolResult;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Only what the customer needs; internal fields stay out of the model's context. */
function publicOrder(o: Order) {
  return {
    id: o.id,
    status: o.status,
    placedAt: o.placedAt,
    shippedAt: o.shippedAt,
    deliveredAt: o.deliveredAt,
    carrier: o.carrier,
    trackingNumber: o.trackingNumber,
    total: o.total,
    refunded: o.refunded,
    currency: o.currency,
    items: o.items.map((i) => `${i.qty} × ${i.name}`),
  };
}

const TOOLS: ToolDef[] = [
  {
    spec: {
      name: 'lookup_order',
      description:
        "Look up the customer's order status, shipping and delivery details. Pass order_id when the customer gives one; omit it to list their recent orders. Only orders that belong to this customer are returned.",
      parameters: {
        type: 'object',
        properties: { order_id: { type: 'string', description: 'Order number such as ORD-1042' } },
        additionalProperties: false,
      },
    },
    run(args, { store, conversation }) {
      const email = conversation.customer.email;
      const id = str(args.order_id).toUpperCase();
      if (!id) return { orders: store.ordersFor(email).slice(0, 5).map(publicOrder) };
      const order = store.order(id);
      // Same answer for "doesn't exist" and "belongs to someone else": never confirm other customers' orders.
      if (!order || order.customerEmail.toLowerCase() !== email.toLowerCase()) return { found: false, orderId: id };
      return { found: true, order: publicOrder(order) };
    },
  },
  {
    spec: {
      name: 'request_refund',
      description: `Create a refund request for a human supervisor to approve. It does NOT move money. Eligible: shipped or delivered orders of this customer, within ${REFUND_WINDOW_DAYS} days of delivery, up to the amount not yet refunded. Omit amount for a full refund.`,
      parameters: {
        type: 'object',
        properties: {
          order_id: { type: 'string', description: 'Order number such as ORD-1042' },
          amount: { type: 'number', description: 'Amount to refund; defaults to the remaining refundable amount' },
          reason: { type: 'string', description: "The customer's reason, in their words" },
        },
        required: ['order_id', 'reason'],
        additionalProperties: false,
      },
    },
    run(args, { store, conversation, now }) {
      const id = str(args.order_id).toUpperCase();
      const order = store.order(id);
      const deny = (reason: string) => ({ created: false, orderId: id, reason });
      if (!order || order.customerEmail.toLowerCase() !== conversation.customer.email.toLowerCase()) {
        return deny("I couldn't find that order on your account.");
      }
      if (order.status === 'cancelled') return deny('The order was cancelled, so there is nothing to refund.');
      if (order.status === 'processing') return deny("It hasn't shipped yet, so it can be cancelled instead of refunded.");
      const reference = order.deliveredAt ?? order.shippedAt ?? order.placedAt;
      const ageDays = (Date.parse(now) - Date.parse(reference)) / 86_400_000;
      if (ageDays > REFUND_WINDOW_DAYS) return deny(`It is outside the ${REFUND_WINDOW_DAYS}-day refund window.`);
      if (store.pendingRefundFor(order.id)) return deny('There is already a refund request waiting for approval on this order.');
      const remaining = Math.round((order.total - order.refunded) * 100) / 100;
      if (remaining <= 0) return deny('It has already been fully refunded.');
      const requested = typeof args.amount === 'number' && args.amount > 0 ? Math.round(args.amount * 100) / 100 : remaining;
      if (requested > remaining) return deny(`The most that can be refunded is ${remaining.toFixed(2)} ${order.currency}.`);
      const reason = str(args.reason).slice(0, 500) || 'Not given';
      const refund = store.createRefund({
        conversationId: conversation.id,
        orderId: order.id,
        customerEmail: order.customerEmail,
        amount: requested,
        currency: order.currency,
        reason,
        requestedAt: now,
      });
      store.setStatus(conversation, 'pending_approval', now);
      return { created: true, refundId: refund.id, orderId: order.id, amount: requested, currency: order.currency, status: 'pending_approval' };
    },
  },
  {
    spec: {
      name: 'search_faq',
      description: 'Search the help-centre articles (shipping, returns, payments, account). Use for policy and how-to questions. Answer only from the returned text.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'The question in plain words' } },
        required: ['query'],
        additionalProperties: false,
      },
    },
    run(args, { store }) {
      return { results: store.faqIndex.search(str(args.query), 3) };
    },
  },
  {
    spec: {
      name: 'handoff_to_human',
      description: 'Pass the conversation to the human support team. Use when the customer asks for a person, is upset, or you cannot answer from the tools.',
      parameters: {
        type: 'object',
        properties: { reason: { type: 'string', description: 'Short reason for the team' } },
        required: ['reason'],
        additionalProperties: false,
      },
    },
    run(args, { store, conversation, now }) {
      const reason = str(args.reason).slice(0, 200) || 'Not specified';
      conversation.handoffReason = reason;
      store.setStatus(conversation, 'handoff', now);
      return { handedOff: true, reason };
    },
  },
];

export const toolSpecs: ToolSpec[] = TOOLS.map((t) => t.spec);

/** Validate arguments against the declared schema, then run. Errors come back as data so the model can recover. */
export function runTool(name: string, args: Record<string, unknown>, ctx: ToolContext): { ok: boolean; result: ToolResult } {
  const tool = TOOLS.find((t) => t.spec.name === name);
  if (!tool) return { ok: false, result: { error: `Unknown tool "${name}"` } };
  const { properties, required = [] } = tool.spec.parameters;
  for (const key of required) {
    if (args[key] === undefined || args[key] === null || args[key] === '') return { ok: false, result: { error: `Missing required argument "${key}"` } };
  }
  for (const [key, value] of Object.entries(args)) {
    const prop = properties[key];
    if (!prop) return { ok: false, result: { error: `Unexpected argument "${key}"` } };
    if (value !== undefined && typeof value !== prop.type) return { ok: false, result: { error: `Argument "${key}" must be a ${prop.type}` } };
  }
  try {
    return { ok: true, result: tool.run(args, ctx) };
  } catch (err) {
    return { ok: false, result: { error: err instanceof Error ? err.message : 'Tool failed' } };
  }
}
