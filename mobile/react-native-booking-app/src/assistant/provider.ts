import { Booking, Service, StaffMember } from '../api/types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** Optional shortcut the UI renders as a button under the message. */
  action?: AssistantAction;
}

export type AssistantAction =
  | { type: 'book'; serviceId: string; label: string }
  | { type: 'open-bookings'; label: string }
  | { type: 'call'; label: string };

export interface AssistantContext {
  services: Service[];
  staff: StaffMember[];
  bookings: Booking[];
  now: Date;
  customerName?: string;
}

export interface AssistantReply {
  text: string;
  action?: AssistantAction;
  /** Follow-up questions to offer as chips. */
  suggestions?: string[];
}

/**
 * Anything that can answer a customer's question. The app ships with an offline,
 * rule-based provider; a hosted model can be plugged in behind the same interface.
 */
export interface AssistantProvider {
  readonly name: string;
  reply(history: ChatMessage[], context: AssistantContext): Promise<AssistantReply>;
}
