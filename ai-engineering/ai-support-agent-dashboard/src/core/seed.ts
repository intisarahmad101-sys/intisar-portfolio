import { runAgentTurn } from './agent.js';
import { decideRefund } from './approvals.js';
import { OfflineProvider } from './llm/offline.js';
import { SupportStore } from './store.js';
import type { Channel, Conversation, Customer, Faq, Order, User } from './types.js';

/**
 * Deterministic demo data for a fictional store. Conversations are produced by running the real agent
 * (offline engine) on scripted customer messages, so every transcript, tool call and metric is consistent.
 */

export const DEMO_USERS: (User & { password: string })[] = [
  { id: 'u_agent', name: 'Alex Morgan', email: 'agent@northwind.test', role: 'agent', password: 'demo' },
  { id: 'u_super', name: 'Priya Shah', email: 'supervisor@northwind.test', role: 'supervisor', password: 'demo' },
];

const FIRST = ['Maria', 'James', 'Aisha', 'Tom', 'Sofia', 'Daniel', 'Chloe', 'Omar', 'Emma', 'Lucas', 'Hannah', 'Ravi', 'Grace', 'Ethan', 'Zara', 'Noah', 'Lily', 'Mateo', 'Ava', 'Samuel', 'Nora', 'Leo', 'Isla', 'Yusuf'];
const LAST = ['Lopez', 'Carter', 'Khan', 'Baker', 'Rossi', 'Kim', 'Dubois', 'Haddad', 'Wilson', 'Silva', 'Becker', 'Patel', 'Murphy', 'Nguyen', 'Ali', 'Fischer', 'Evans', 'Garcia', 'Brown', 'Okafor', 'Lindqvist', 'Moreau', 'Walsh', 'Demir'];
const PRODUCTS = [
  { sku: 'LMP-210', name: 'Ceramic table lamp', price: 64 },
  { sku: 'THR-118', name: 'Wool throw blanket', price: 89 },
  { sku: 'MUG-004', name: 'Stoneware mug set (4)', price: 36 },
  { sku: 'PLN-330', name: 'Linen curtain panel', price: 48 },
  { sku: 'RUG-512', name: 'Jute area rug 5x8', price: 159 },
  { sku: 'CND-077', name: 'Soy candle trio', price: 29 },
  { sku: 'VAS-145', name: 'Glass bud vase', price: 22 },
  { sku: 'PIL-260', name: 'Velvet cushion cover', price: 27 },
  { sku: 'BSK-091', name: 'Seagrass storage basket', price: 42 },
  { sku: 'CLK-303', name: 'Oak wall clock', price: 75 },
];
const CARRIERS = ['UPS', 'FedEx', 'USPS', 'DHL'];

export const FAQS: Faq[] = [
  { id: 'faq-shipping-time', question: 'How long does shipping take?', answer: 'Orders ship within 1-2 business days. Standard delivery takes 3-5 business days after shipping, express takes 1-2.', tags: ['shipping', 'delivery', 'time', 'arrive', 'long'] },
  { id: 'faq-shipping-cost', question: 'How much is shipping?', answer: 'Standard shipping is free on orders over $75; below that it is $6.95. Express shipping is $14.95.', tags: ['shipping', 'cost', 'free', 'price', 'fee'] },
  { id: 'faq-international', question: 'Do you ship internationally?', answer: 'We ship to the US, Canada, the UK and the EU. International orders take 7-12 business days and duties are calculated at checkout.', tags: ['international', 'abroad', 'country', 'canada', 'uk', 'europe'] },
  { id: 'faq-returns', question: 'What is your return policy?', answer: 'You can return unused items within 30 days of delivery for a full refund. Return shipping is free for damaged or incorrect items.', tags: ['return', 'policy', 'days', 'exchange'] },
  { id: 'faq-start-return', question: 'How do I start a return?', answer: 'Go to Orders in your account, choose the item and select "Start a return". You will get a prepaid label by email within a few minutes.', tags: ['return', 'start', 'label', 'send', 'back'] },
  { id: 'faq-refund-time', question: 'How long do refunds take?', answer: 'Approved refunds go back to your original payment method within 5-10 business days, depending on your bank.', tags: ['refund', 'time', 'long', 'bank', 'money'] },
  { id: 'faq-payment', question: 'Which payment methods do you accept?', answer: 'We accept Visa, Mastercard, American Express, PayPal, Apple Pay and Google Pay.', tags: ['payment', 'pay', 'card', 'paypal', 'methods'] },
  { id: 'faq-address', question: 'Can I change my delivery address?', answer: 'Yes, if the order has not shipped. Reply with the new address and order number and we will update it; after shipping, the carrier can redirect it.', tags: ['address', 'change', 'delivery', 'update'] },
  { id: 'faq-cancel', question: 'Can I cancel my order?', answer: 'Orders can be cancelled until they ship, usually within 2 hours of purchase. After shipping, you can return the item instead.', tags: ['cancel', 'order', 'cancellation'] },
  { id: 'faq-damaged', question: 'My item arrived damaged. What should I do?', answer: 'Sorry about that! Send a photo of the damage with your order number and we will send a replacement or a full refund, your choice.', tags: ['damaged', 'broken', 'cracked', 'arrived'] },
  { id: 'faq-password', question: 'How do I reset my password?', answer: 'Use "Forgot password" on the sign-in page. The reset link is valid for 30 minutes; check your spam folder if it does not arrive.', tags: ['password', 'reset', 'login', 'account', 'sign'] },
  { id: 'faq-discount', question: 'Why did my discount code not work?', answer: 'Codes can\'t be combined and most exclude sale items. Check the expiry date in the email; if it still fails, send us the code and we will apply it.', tags: ['discount', 'code', 'coupon', 'promo', 'voucher'] },
  { id: 'faq-warranty', question: 'Do your products have a warranty?', answer: 'All furniture and lighting has a 1-year warranty against manufacturing defects. Textiles and ceramics are covered for 90 days.', tags: ['warranty', 'guarantee', 'defect', 'lamp', 'furniture', 'lighting'] },
];

const FAQ_QUESTIONS = [
  'How long does shipping usually take?',
  'Is shipping free?',
  'Do you ship to Canada?',
  'What is your return policy?',
  'How do I start a return for something I bought?',
  'How long does it take to get my refund?',
  'Can I pay with PayPal?',
  'I need to change my delivery address',
  'Can I cancel my order before it ships?',
  'How do I reset my password? The login page keeps rejecting me',
  'My discount code is not working at checkout',
  'Is there a warranty on the lamps?',
];
const UNKNOWN_QUESTIONS = [
  'Do you offer corporate gift wrapping for 200 units?',
  'Can I collect my parcel from your warehouse in person?',
  'Are your candles safe for cats?',
  'Do you have a physical showroom I can visit?',
];
const HUMAN_ASKS = ['Can I speak to a real person please?', 'I want to talk to a manager.', 'Please connect me with a human.'];
const UPSET = ['This is unacceptable, my order is late again and nobody replies.', 'Worst experience ever. Third time the rug came with the wrong size.'];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SeedOptions {
  now?: string;
  seed?: number;
  days?: number;
}

export async function createDemoStore(opts: SeedOptions = {}): Promise<SupportStore> {
  const nowMs = Date.parse(opts.now ?? new Date().toISOString());
  const rand = mulberry32(opts.seed ?? 42);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const between = (a: number, b: number) => a + rand() * (b - a);
  const DAY = 86_400_000;
  const iso = (ms: number) => new Date(ms).toISOString();

  const customers: Customer[] = FIRST.map((f, i) => ({
    id: `cus_${i + 1}`,
    name: `${f} ${LAST[i]}`,
    email: `${f}.${LAST[i]}`.toLowerCase() + '@example.com',
  }));

  const orders: Order[] = [];
  let orderNo = 1001;
  for (const c of customers) {
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const placed = nowMs - between(0.2, 60) * DAY;
      const items = Array.from({ length: 1 + Math.floor(rand() * 2) }, () => {
        const p = pick(PRODUCTS);
        return { sku: p.sku, name: p.name, qty: 1 + Math.floor(rand() * 2), price: p.price };
      });
      const total = Math.round(items.reduce((s, i) => s + i.qty * i.price, 0) * 100) / 100;
      const ageDays = (nowMs - placed) / DAY;
      const cancelled = rand() < 0.04;
      const status: Order['status'] = cancelled ? 'cancelled' : ageDays < 1.5 ? 'processing' : ageDays < 5 ? 'shipped' : 'delivered';
      const shipped = status === 'shipped' || status === 'delivered' ? placed + between(0.5, 1.5) * DAY : undefined;
      const delivered = status === 'delivered' && shipped ? shipped + between(2, 4) * DAY : undefined;
      orders.push({
        id: `ORD-${orderNo++}`,
        customerEmail: c.email,
        status,
        items,
        total,
        currency: 'USD',
        placedAt: iso(placed),
        shippedAt: shipped ? iso(shipped) : undefined,
        deliveredAt: delivered ? iso(delivered) : undefined,
        carrier: shipped ? pick(CARRIERS) : undefined,
        trackingNumber: shipped ? `1Z${Math.floor(rand() * 1e10).toString().padStart(10, '0')}` : undefined,
        refunded: 0,
      });
    }
  }

  // The first customer is kept for the live "Try the agent" demo: make sure they always have a
  // recently delivered order that is still inside the refund window, whatever today's date is.
  const demoCustomer = customers[0];
  const demoOrders = orders.filter((o) => o.customerEmail === demoCustomer.email);
  // Older deliveries would sit outside the 30-day window, so the demo customer only has recent ones.
  for (const o of demoOrders) {
    if (o.status === 'delivered' && o.deliveredAt && nowMs - Date.parse(o.deliveredAt) >= 20 * DAY) {
      const placed = nowMs - between(8, 18) * DAY;
      Object.assign(o, { placedAt: iso(placed), shippedAt: iso(placed + DAY), deliveredAt: iso(placed + 3 * DAY) });
    }
  }
  if (!demoOrders.some((o) => o.status === 'delivered' && o.deliveredAt && nowMs - Date.parse(o.deliveredAt) < 20 * DAY)) {
    const o = demoOrders[0];
    const placed = nowMs - 9 * DAY;
    Object.assign(o, {
      status: 'delivered' as const,
      placedAt: iso(placed),
      shippedAt: iso(placed + DAY),
      deliveredAt: iso(placed + 4 * DAY),
      carrier: o.carrier ?? pick(CARRIERS),
      trackingNumber: o.trackingNumber ?? `1Z${Math.floor(rand() * 1e10).toString().padStart(10, '0')}`,
    });
  }

  const store = new SupportStore({ customers, orders, faqs: FAQS, conversations: [], refunds: [] });
  const provider = new OfflineProvider();
  const supervisor = DEMO_USERS[1];
  const days = opts.days ?? 28;

  // Scenario weights: share of conversations of each kind.
  const scenarios: [string, number][] = [
    ['order_status', 24], ['order_list', 7], ['refund', 12], ['refund_late', 4], ['faq', 35], ['unknown', 6], ['human', 7], ['upset', 5],
  ];
  const totalWeight = scenarios.reduce((s, [, w]) => s + w, 0);
  const scenario = () => {
    let r = rand() * totalWeight;
    for (const [name, w] of scenarios) if ((r -= w) < 0) return name;
    return 'faq';
  };
  const channel = (): Channel => (rand() < 0.6 ? 'chat' : rand() < 0.62 ? 'email' : 'whatsapp');

  for (let d = days - 1; d >= 0; d--) {
    const dayStart = nowMs - (d + 1) * DAY;
    const weekday = new Date(dayStart).getUTCDay();
    const base = weekday === 0 || weekday === 6 ? 4 : 8;
    const count = base + Math.floor(rand() * 4) + Math.floor((days - d) / 9);
    for (let k = 0; k < count; k++) {
      let t = dayStart + between(0.05, 0.95) * DAY;
      if (t > nowMs - 60_000) t = nowMs - between(5, 90) * 60_000;
      const clock = () => iso(t);
      const advance = (minS: number, maxS: number) => {
        t = Math.min(t + between(minS, maxS) * 1000, nowMs - 1000);
      };
      const customer = pick(customers.slice(1));
      const theirs = store.ordersFor(customer.email).filter((o) => Date.parse(o.placedAt) < t);
      const kind = scenario();
      const conv = store.createConversation(customer, channel(), '', clock());
      const say = async (text: string) => {
        await runAgentTurn({ store, provider, conversation: conv, text, clock: () => (advance(1, 4), clock()) });
        advance(60, 600);
      };

      const recentDelivered = theirs.filter((o) => o.status === 'delivered' && o.deliveredAt && t - Date.parse(o.deliveredAt) < 25 * DAY && Date.parse(o.deliveredAt) < t);
      const oldDelivered = theirs.filter((o) => o.status === 'delivered' && o.deliveredAt && t - Date.parse(o.deliveredAt) > 35 * DAY);

      if (kind === 'order_status' && theirs.length) {
        const o = pick(theirs);
        conv.subject = `Where is ${o.id}?`;
        await say(pick([`Hi, where is my order ${o.id}?`, `Can you check the status of order ${o.id}?`, `Has ${o.id} shipped yet?`]));
        if (rand() < 0.7) await say(pick(['Thanks!', 'Thank you, that helps.', 'Perfect, thanks']));
      } else if (kind === 'order_list' && theirs.length) {
        conv.subject = 'Order status';
        await say('Hi, has my order shipped yet?');
        const o = pick(theirs);
        await say(`The ${o.id} one please`);
        if (rand() < 0.6) await say('Great, thank you');
      } else if (kind === 'refund' && recentDelivered.length) {
        const o = pick(recentDelivered);
        conv.subject = `Refund for ${o.id}`;
        await say(pick([`The ${o.items[0].name.toLowerCase()} from ${o.id} arrived cracked. I'd like a refund please.`, `I want a refund for order ${o.id}, it's not what I expected.`, `Order ${o.id} came damaged, can I get my money back?`]));
      } else if (kind === 'refund_late' && oldDelivered.length) {
        const o = pick(oldDelivered);
        conv.subject = `Refund for ${o.id}`;
        await say(`I'd like a refund for ${o.id}, I never used it.`);
        if (rand() < 0.5) await say('Can I talk to someone about this?');
      } else if (kind === 'unknown') {
        const q = pick(UNKNOWN_QUESTIONS);
        conv.subject = q;
        await say(q);
      } else if (kind === 'human') {
        conv.subject = 'Asked for a person';
        await say(pick(HUMAN_ASKS));
      } else if (kind === 'upset') {
        conv.subject = 'Complaint';
        await say(pick(UPSET));
      } else {
        const q = pick(FAQ_QUESTIONS);
        conv.subject = q;
        await say(q);
        if (rand() < 0.55) await say(pick(['Thanks!', 'Great, thank you', 'That\'s all, thanks']));
      }
      if (!conv.subject) conv.subject = conv.messages[0]?.content.slice(0, 60) ?? 'Conversation';

      finishLifecycle(conv, t);
    }
  }

  // Keep the approval queue populated on any date: at least two refund requests from the last
  // day stay pending for a supervisor to decide.
  const MIN_PENDING = 2;
  let pending = store.refunds.filter((r) => r.status === 'pending').length;
  for (const customer of customers.slice(1)) {
    if (pending >= MIN_PENDING) break;
    const t0 = nowMs - between(2, 20) * 3_600_000;
    const candidate = store
      .ordersFor(customer.email)
      .find(
        (o) =>
          o.status === 'delivered' &&
          o.deliveredAt &&
          t0 - Date.parse(o.deliveredAt) < 25 * DAY &&
          o.refunded === 0 &&
          !store.refunds.some((r) => r.orderId === o.id),
      );
    if (!candidate) continue;
    let t = t0;
    const conv = store.createConversation(customer, 'chat', `Refund for ${candidate.id}`, iso(t));
    await runAgentTurn({
      store,
      provider,
      conversation: conv,
      text: `Order ${candidate.id} came damaged, can I get my money back?`,
      clock: () => ((t = Math.min(t + between(1, 4) * 1000, nowMs - 1000)), iso(t)),
    });
    pending = store.refunds.filter((r) => r.status === 'pending').length;
  }

  function finishLifecycle(conv: Conversation, lastT: number) {
    const age = nowMs - lastT;
    if (conv.status === 'pending_approval' && age > 2 * DAY) {
      const refund = store.refunds.find((r) => r.conversationId === conv.id && r.status === 'pending');
      if (refund) {
        const decidedAt = iso(Math.min(lastT + between(1, 8) * 3_600_000, nowMs - 60_000));
        decideRefund(store, supervisor, refund.id, rand() < 0.82 ? 'approve' : 'reject', decidedAt, 'Outside our damage policy based on the photos.');
      }
    }
    if (conv.status === 'handoff' && age > 1.5 * DAY) {
      const at = iso(lastT + between(0.5, 4) * 3_600_000);
      store.addMessage(conv, { role: 'human', content: 'Hi, this is the support team. I have sorted this out for you and sent the details by email.', at });
      conv.resolvedBy = 'human';
      store.setStatus(conv, 'resolved', at);
    }
    if (conv.status === 'open' && age > DAY) {
      // No reply from the customer for 24 hours after a complete answer: auto-closed as resolved by the agent.
      conv.resolvedBy = 'agent';
      store.setStatus(conv, 'resolved', conv.updatedAt);
    }
    if (conv.status === 'resolved' && rand() < 0.45) {
      const r = rand();
      conv.csat = conv.resolvedBy === 'human' ? (r < 0.45 ? 5 : r < 0.75 ? 4 : r < 0.9 ? 3 : 2) : r < 0.55 ? 5 : r < 0.85 ? 4 : r < 0.95 ? 3 : r < 0.98 ? 2 : 1;
    }
  }

  return store;
}
