import { answer, createHttpProvider, detectIntent } from '../src/assistant';
import { ruleBasedProvider } from '../src/assistant/ruleBased';
import { AssistantContext } from '../src/assistant/provider';
import { Booking } from '../src/api/types';
import { SERVICES, STAFF } from '../src/data/seed';

const NOW = new Date(2027, 2, 2, 9, 0);
const booking: Booking = {
  id: 'b1',
  serviceId: 'sv-facial',
  staffId: 'st-priya',
  startsAt: new Date(2027, 2, 4, 11, 0).toISOString(),
  durationMin: 60,
  priceCents: 7500,
  status: 'confirmed',
  createdAt: NOW.toISOString(),
};
const ctx: AssistantContext = {
  services: SERVICES,
  staff: STAFF,
  bookings: [booking],
  now: NOW,
  customerName: 'Sara Malik',
};

describe('rule-based assistant', () => {
  it.each([
    ['What are your opening hours?', 'hours'],
    ['Are you open on Sunday?', 'hours'],
    ['How much is a haircut?', 'price'],
    ['When is my next appointment?', 'next-booking'],
    ['Can I cancel my booking?', 'cancel'],
    ['Where can I park?', 'location'],
    ['Do you take card payments?', 'payment'],
    ['hello', 'greeting'],
    ['What would you recommend for a first time visit?', 'popular'],
    ['Who are your stylists?', 'staff'],
    ['I want to talk to a person', 'human'],
  ])('detects "%s" as %s', (q, intent) => {
    expect(detectIntent(q)).toBe(intent);
  });

  it('quotes the price of the service asked about, with a booking shortcut', () => {
    const r = answer('How much is a haircut?', ctx);
    expect(r.text).toContain('Signature haircut is $45');
    expect(r.action).toMatchObject({ type: 'book', serviceId: 'sv-cut' });
    expect(answer('price of a gel manicure', ctx).action).toMatchObject({ serviceId: 'sv-mani' });
    expect(answer('how much for a massage', ctx).text).toMatch(/massage/i);
  });

  it('lists all prices when no service is named', () => {
    expect(answer('What are your prices?', ctx).text).toContain('Deep tissue massage: $85');
  });

  it('says so instead of answering with an empty list when the menu is not loaded', () => {
    expect(answer('What are your prices?', { ...ctx, services: [] }).text).toContain("can't load the price list");
  });

  it("answers with the customer's own next booking", () => {
    const r = answer('When is my next appointment?', ctx);
    expect(r.text).toContain('Hydrating facial with Priya Nandan on Thursday, 4 Mar at 11:00 AM');
    const none = answer('When is my next appointment?', { ...ctx, bookings: [] });
    expect(none.text).toContain("don't have any upcoming");
  });

  it('greets by first name and gives the policy and contact details', () => {
    expect(answer('hi', ctx).text).toMatch(/^Hi Sara!/);
    expect(answer('cancellation policy', ctx).text).toContain('12 hours');
    expect(answer('can I speak to someone', ctx).action?.type).toBe('call');
    expect(answer('what services do you offer', ctx).text).toContain('Massage: Deep tissue massage');
  });

  it('describes a service mentioned without a question word, and admits when it does not know', () => {
    expect(answer('facial', ctx).text).toContain('Hydrating facial');
    const r = answer('Do you sell concert tickets?', ctx);
    expect(r.text).toContain("I'm not sure");
    expect(r.suggestions?.length).toBeGreaterThan(0);
  });

  it('provider replies to the latest user message', async () => {
    const r = await ruleBasedProvider.reply(
      [
        { id: '1', role: 'user', text: 'hello' },
        { id: '2', role: 'assistant', text: 'Hi!' },
        { id: '3', role: 'user', text: 'opening hours?' },
      ],
      ctx,
    );
    expect(r.text).toContain("We're open");
  });
});

describe('HTTP provider', () => {
  const history = [{ id: '1', role: 'user' as const, text: 'opening hours?' }];

  it('returns the remote answer and sends no secrets', async () => {
    const fetchImpl = jest.fn(
      async () => new Response(JSON.stringify({ text: 'Remote answer', suggestions: ['x'] }), { status: 200 }),
    );
    const p = createHttpProvider('https://example.test/chat', ruleBasedProvider, fetchImpl as unknown as typeof fetch);
    const r = await p.reply(history, ctx);
    expect(r).toEqual({ text: 'Remote answer', suggestions: ['x'] });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.messages).toEqual([{ role: 'user', text: 'opening hours?' }]);
    expect(Object.keys(init.headers as object)).not.toContain('Authorization');
  });

  it('falls back to the offline answer on errors', async () => {
    const failing = jest.fn(async () => new Response('nope', { status: 500 }));
    const p = createHttpProvider('https://example.test/chat', ruleBasedProvider, failing as unknown as typeof fetch);
    expect((await p.reply(history, ctx)).text).toContain("We're open");
    const throwing = jest.fn(async () => {
      throw new Error('offline');
    });
    const p2 = createHttpProvider('https://example.test/chat', ruleBasedProvider, throwing as unknown as typeof fetch);
    expect((await p2.reply(history, ctx)).text).toContain("We're open");
  });
});
