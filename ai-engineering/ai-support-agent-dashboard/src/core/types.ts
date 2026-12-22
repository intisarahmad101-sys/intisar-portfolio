export type Role = 'agent' | 'supervisor';
export type Channel = 'chat' | 'email' | 'whatsapp';
export type ConversationStatus = 'open' | 'pending_approval' | 'handoff' | 'resolved';
export type OrderStatus = 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type RefundStatus = 'pending' | 'approved' | 'rejected';

export interface Customer {
  id: string;
  name: string;
  email: string;
}

export interface OrderItem {
  sku: string;
  name: string;
  qty: number;
  price: number;
}

export interface Order {
  id: string;
  customerEmail: string;
  status: OrderStatus;
  items: OrderItem[];
  total: number;
  currency: string;
  placedAt: string;
  shippedAt?: string;
  deliveredAt?: string;
  carrier?: string;
  trackingNumber?: string;
  refunded: number;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  tags: string[];
}

export interface ToolCallRecord {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result: unknown;
  ok: boolean;
}

export interface Message {
  id: string;
  role: 'customer' | 'agent' | 'human' | 'tool' | 'system';
  content: string;
  at: string;
  tool?: ToolCallRecord;
}

export interface Conversation {
  id: string;
  customer: Customer;
  channel: Channel;
  subject: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;
  firstResponseSeconds: number | null;
  messages: Message[];
  handoffReason?: string;
  resolvedBy?: 'agent' | 'human';
  csat?: number;
}

export interface RefundRequest {
  id: string;
  conversationId: string;
  orderId: string;
  customerEmail: string;
  amount: number;
  currency: string;
  reason: string;
  status: RefundStatus;
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  note?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface ConversationSummary {
  id: string;
  customer: Customer;
  channel: Channel;
  subject: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  toolCalls: number;
  lastMessage: string;
  handoffReason?: string;
  csat?: number;
}
