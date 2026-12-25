import { BUSINESS, CATEGORY_LABELS } from '../data/seed';
import { formatDateLong, formatDuration, formatPrice, formatTime } from '../lib/dates';
import { isUpcoming } from '../lib/slots';
import { AssistantContext, AssistantProvider, AssistantReply, ChatMessage } from './provider';

export const STARTER_QUESTIONS = [
  'What are your opening hours?',
  'How much is a haircut?',
  'When is my next appointment?',
  'What is your cancellation policy?',
];

interface Intent {
  id: string;
  keywords: string[];
  answer(ctx: AssistantContext, text: string): AssistantReply;
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Find a service mentioned in the question by name words or category. */
export function matchService(ctx: AssistantContext, text: string) {
  const q = ` ${normalise(text)} `;
  let best: { score: number; service: AssistantContext['services'][number] } | null = null;
  for (const service of ctx.services) {
    const words = normalise(service.name)
      .split(' ')
      .filter((w) => w.length > 3);
    const aliases: Record<string, string[]> = {
      hair: ['haircut', 'cut', 'trim', 'hair'],
      skin: ['facial', 'skin', 'brow', 'brows', 'eyebrow'],
      nails: ['nail', 'nails', 'manicure', 'mani', 'gel'],
      massage: ['massage', 'back', 'tissue', 'relax'],
    };
    let score = words.filter((w) => q.includes(` ${w}`)).length * 2;
    score += aliases[service.category].filter((a) => q.includes(` ${a} `) || q.includes(` ${a}s `)).length;
    if (service.popular) score += 0.1;
    if (score > 0.5 && (!best || score > best.score)) best = { score, service };
  }
  return best?.service;
}

const intents: Intent[] = [
  {
    id: 'greeting',
    keywords: ['hi', 'hello', 'hey', 'salam', 'good morning', 'good evening'],
    answer: (ctx) => ({
      text: `Hi${ctx.customerName ? ` ${ctx.customerName.split(' ')[0]}` : ''}! I can help with prices, opening hours, your bookings and our policies. What would you like to know?`,
      suggestions: STARTER_QUESTIONS.slice(0, 3),
    }),
  },
  {
    id: 'next-booking',
    keywords: ['my appointment', 'my booking', 'next appointment', 'next booking', 'when is my', 'upcoming'],
    answer: (ctx) => {
      const next = ctx.bookings
        .filter((b) => isUpcoming(b, ctx.now))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
      if (!next) {
        return {
          text: "You don't have any upcoming appointments. Want to book one?",
          action: { type: 'open-bookings', label: 'See my bookings' },
          suggestions: ['What is popular?'],
        };
      }
      const service = ctx.services.find((s) => s.id === next.serviceId);
      const member = ctx.staff.find((m) => m.id === next.staffId);
      const start = new Date(next.startsAt);
      return {
        text: `Your next appointment is ${service?.name ?? 'booked'} with ${member?.name ?? 'our team'} on ${formatDateLong(start)} at ${formatTime(start)}.`,
        action: { type: 'open-bookings', label: 'Manage booking' },
      };
    },
  },
  {
    id: 'cancel',
    keywords: [
      'cancel',
      'cancellation',
      'cancel my',
      'reschedule',
      'reschedule my',
      'change my',
      'move my',
      'late',
      'refund',
    ],
    answer: () => ({
      text: `You can cancel or move a booking for free up to ${BUSINESS.cancellationHours} hours before it starts, right from My bookings. Closer to the time, please call us on ${BUSINESS.phone} and we'll do our best to help.`,
      action: { type: 'open-bookings', label: 'Open my bookings' },
    }),
  },
  {
    id: 'hours',
    keywords: [
      'hours',
      'open',
      'opening',
      'close',
      'closing',
      'closed',
      'sunday',
      'monday',
      'saturday',
      'weekend',
      'time do you',
    ],
    answer: () => ({
      text: `We're open ${BUSINESS.hoursText}. Individual team members have their own schedules, so the booking screen only shows times they're in.`,
      suggestions: ['Where are you located?'],
    }),
  },
  {
    id: 'location',
    keywords: ['where', 'address', 'location', 'located', 'parking', 'park', 'directions', 'find you'],
    answer: () => ({
      text: `You'll find us at ${BUSINESS.address}. There's free street parking after 6 PM and a paid car park two minutes' walk away.`,
    }),
  },
  {
    id: 'payment',
    keywords: ['pay', 'payment', 'card', 'cash', 'deposit', 'tip', 'gift'],
    answer: () => ({
      text: 'You pay at the salon after your appointment, by card or cash. No deposit is needed to book. Gift cards are available at the front desk.',
    }),
  },
  {
    id: 'price',
    keywords: ['price', 'cost', 'how much', 'expensive', 'cheap', 'rate', 'charge', 'fee'],
    answer: (ctx, text) => {
      const service = matchService(ctx, text);
      if (service) {
        return {
          text: `${service.name} is ${formatPrice(service.priceCents)} and takes about ${formatDuration(service.durationMin)}. ${service.description}`,
          action: { type: 'book', serviceId: service.id, label: `Book ${service.name.toLowerCase()}` },
        };
      }
      if (ctx.services.length === 0) {
        return {
          text: `I can't load the price list right now. Please try again in a moment or call us on ${BUSINESS.phone}.`,
        };
      }
      const lines = ctx.services.map((s) => `• ${s.name}: ${formatPrice(s.priceCents)}`).join('\n');
      return { text: `Here's our price list:\n${lines}` };
    },
  },
  {
    id: 'popular',
    keywords: ['popular', 'recommend', 'suggest', 'best', 'first time', 'new here'],
    answer: (ctx) => {
      const popular = ctx.services.filter((s) => s.popular);
      const names = popular.map((s) => `${s.name} (${formatPrice(s.priceCents)})`).join(', ');
      return {
        text: `Our most-booked services are ${names}. Tell me what you're after and I'll point you to the right one.`,
        action: popular[0]
          ? { type: 'book', serviceId: popular[0].id, label: `Book ${popular[0].name.toLowerCase()}` }
          : undefined,
      };
    },
  },
  {
    id: 'staff',
    keywords: ['who', 'staff', 'stylist', 'therapist', 'team', 'specialist'],
    answer: (ctx) => ({
      text: `Our team: ${ctx.staff.map((m) => `${m.name}, ${m.role.toLowerCase()}`).join('; ')}. You can pick someone when booking or choose "Any available".`,
    }),
  },
  {
    id: 'services',
    keywords: ['services', 'what do you do', 'offer', 'menu', 'treatments'],
    answer: (ctx) => {
      const byCat = Object.entries(CATEGORY_LABELS)
        .map(([cat, label]) => {
          const names = ctx.services.filter((s) => s.category === cat).map((s) => s.name);
          return names.length ? `${label}: ${names.join(', ')}` : null;
        })
        .filter(Boolean)
        .join('\n');
      return { text: `We offer:\n${byCat}` };
    },
  },
  {
    id: 'human',
    keywords: ['human', 'person', 'call', 'phone', 'speak', 'talk to', 'contact', 'email'],
    answer: () => ({
      text: `You can reach the front desk on ${BUSINESS.phone} or ${BUSINESS.email}. We reply to emails within one business day.`,
      action: { type: 'call', label: 'Call the salon' },
    }),
  },
];

/** Score each intent by keyword hits; multi-word keywords count more. */
export function detectIntent(text: string): string | null {
  const q = ` ${normalise(text)} `;
  let best: { id: string; score: number } | null = null;
  for (const intent of intents) {
    let score = 0;
    for (const k of intent.keywords) {
      if (q.includes(` ${k} `) || q.includes(` ${k}s `)) score += k.includes(' ') ? 2 : 1;
    }
    if (score > 0 && (!best || score > best.score)) best = { id: intent.id, score };
  }
  return best?.id ?? null;
}

export function answer(text: string, ctx: AssistantContext): AssistantReply {
  const id = detectIntent(text);
  const intent = intents.find((i) => i.id === id);
  if (intent) return intent.answer(ctx, text);
  const service = matchService(ctx, text);
  if (service) {
    return {
      text: `${service.name}: ${service.description} It's ${formatPrice(service.priceCents)} for ${formatDuration(service.durationMin)}.`,
      action: { type: 'book', serviceId: service.id, label: 'Book this' },
    };
  }
  return {
    text: `I'm not sure about that one. I can help with prices, opening hours, your bookings and our policies, or you can call the front desk on ${BUSINESS.phone}.`,
    suggestions: STARTER_QUESTIONS,
  };
}

/** Offline provider: deterministic answers from the business data, no network or API key. */
export const ruleBasedProvider: AssistantProvider = {
  name: 'offline',
  async reply(history: ChatMessage[], ctx: AssistantContext) {
    const last = [...history].reverse().find((m) => m.role === 'user');
    return answer(last?.text ?? '', ctx);
  },
};
