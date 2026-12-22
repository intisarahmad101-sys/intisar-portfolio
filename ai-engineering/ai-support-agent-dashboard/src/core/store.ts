import { FaqIndex } from './faq.js';
import type {
  Conversation,
  ConversationStatus,
  ConversationSummary,
  Customer,
  Faq,
  Message,
  Order,
  RefundRequest,
} from './types.js';

export interface StoreData {
  customers: Customer[];
  orders: Order[];
  faqs: Faq[];
  conversations: Conversation[];
  refunds: RefundRequest[];
}

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

/** In-memory data store. Swap for PostgreSQL in production; the agent and API only use these methods. */
export class SupportStore {
  readonly customers: Customer[];
  readonly orders: Order[];
  readonly faqs: Faq[];
  readonly conversations: Conversation[];
  readonly refunds: RefundRequest[];
  readonly faqIndex: FaqIndex;
  private seq = 0;

  constructor(data: StoreData) {
    this.customers = data.customers;
    this.orders = data.orders;
    this.faqs = data.faqs;
    this.conversations = data.conversations;
    this.refunds = data.refunds;
    this.faqIndex = new FaqIndex(this.faqs);
    this.seq = this.conversations.length + this.refunds.length + 1000;
  }

  nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${this.seq.toString(36)}`;
  }

  customerByEmail(email: string): Customer | undefined {
    return this.customers.find((c) => c.email.toLowerCase() === email.toLowerCase());
  }

  order(id: string): Order | undefined {
    return this.orders.find((o) => o.id.toUpperCase() === id.toUpperCase());
  }

  ordersFor(email: string): Order[] {
    return this.orders
      .filter((o) => o.customerEmail.toLowerCase() === email.toLowerCase())
      .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  }

  conversation(id: string): Conversation {
    const c = this.conversations.find((x) => x.id === id);
    if (!c) throw new NotFoundError(`Conversation ${id} not found`);
    return c;
  }

  createConversation(customer: Customer, channel: Conversation['channel'], subject: string, at: string): Conversation {
    const c: Conversation = {
      id: this.nextId('conv'),
      customer,
      channel,
      subject,
      status: 'open',
      createdAt: at,
      updatedAt: at,
      firstResponseSeconds: null,
      messages: [],
    };
    this.conversations.push(c);
    return c;
  }

  addMessage(conv: Conversation, msg: Omit<Message, 'id'>): Message {
    const m: Message = { id: this.nextId('msg'), ...msg };
    conv.messages.push(m);
    conv.updatedAt = msg.at;
    if (conv.firstResponseSeconds === null && (msg.role === 'agent' || msg.role === 'human')) {
      const firstCustomer = conv.messages.find((x) => x.role === 'customer');
      if (firstCustomer) conv.firstResponseSeconds = Math.max(0, Math.round((Date.parse(msg.at) - Date.parse(firstCustomer.at)) / 1000));
    }
    return m;
  }

  setStatus(conv: Conversation, status: ConversationStatus, at: string) {
    conv.status = status;
    conv.updatedAt = at;
  }

  pendingRefundFor(orderId: string): RefundRequest | undefined {
    return this.refunds.find((r) => r.orderId === orderId && r.status === 'pending');
  }

  createRefund(r: Omit<RefundRequest, 'id' | 'status'>): RefundRequest {
    const refund: RefundRequest = { id: this.nextId('rf'), status: 'pending', ...r };
    this.refunds.push(refund);
    return refund;
  }

  decideRefund(id: string, approve: boolean, by: string, at: string, note?: string): RefundRequest {
    const refund = this.refunds.find((r) => r.id === id);
    if (!refund) throw new NotFoundError(`Refund ${id} not found`);
    if (refund.status !== 'pending') throw new ConflictError(`Refund ${id} was already ${refund.status}`);
    const order = this.order(refund.orderId);
    if (approve && order && order.refunded + refund.amount > order.total + 1e-9) {
      throw new ConflictError(`Refund would exceed the order total for ${order.id}`);
    }
    refund.status = approve ? 'approved' : 'rejected';
    refund.decidedAt = at;
    refund.decidedBy = by;
    refund.note = note;
    if (approve && order) order.refunded = Math.round((order.refunded + refund.amount) * 100) / 100;
    return refund;
  }

  summaries(): ConversationSummary[] {
    return this.conversations
      .map((c) => ({
        id: c.id,
        customer: c.customer,
        channel: c.channel,
        subject: c.subject,
        status: c.status,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        messageCount: c.messages.filter((m) => m.role !== 'tool').length,
        toolCalls: c.messages.filter((m) => m.role === 'tool').length,
        lastMessage: [...c.messages].reverse().find((m) => m.role !== 'tool')?.content ?? '',
        handoffReason: c.handoffReason,
        csat: c.csat,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
