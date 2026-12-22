import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { OfflineProvider } from '../../src/core/llm/offline';
import { createDemoStore } from '../../src/core/seed';
import { SupportService } from '../../src/core/service';
import { createApp } from '../../src/server/app';
import { issueToken, verifyToken } from '../../src/server/auth';

const SECRET = 'test-secret-0123456789abcdefghijklmnop';
const NOW = '2026-12-01T12:00:00.000Z';
let app: ReturnType<typeof createApp>;
let service: SupportService;

async function tokenFor(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'demo' });
  return `Bearer ${res.body.token}`;
}

beforeEach(async () => {
  service = new SupportService(await createDemoStore({ now: NOW }), new OfflineProvider(), () => NOW);
  app = createApp({ service, authSecret: SECRET, chatRateLimit: 5 });
});

describe('auth', () => {
  it('rejects bad credentials and requests without a token', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'agent@northwind.test', password: 'nope' })).status).toBe(401);
    expect((await request(app).get('/api/metrics')).status).toBe(401);
    expect((await request(app).get('/api/metrics').set('authorization', 'Bearer forged.token')).status).toBe(401);
  });

  it('signs tokens that expire and cannot be altered', () => {
    const user = { id: 'u_agent', name: 'Alex Morgan', email: 'agent@northwind.test', role: 'agent' as const };
    const t = issueToken(user, SECRET, 1000);
    expect(verifyToken(t, SECRET, 1001)?.role).toBe('agent');
    expect(verifyToken(t, SECRET, 1000 + 9 * 3600)).toBeNull();
    expect(verifyToken(t, 'other-secret', 1001)).toBeNull();
    const [body, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'u_super', role: 'supervisor', exp: 9e9 })).toString('base64url');
    expect(verifyToken(`${forged}.${sig}`, SECRET, 1001)).toBeNull();
    expect(body).not.toBe(forged);
  });

  it('returns the signed-in user and security headers', async () => {
    const res = await request(app).get('/api/me').set('authorization', await tokenFor('agent@northwind.test'));
    expect(res.body.user).toMatchObject({ name: 'Alex Morgan', role: 'agent' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('dashboard API', () => {
  it('serves metrics, filtered conversations and a conversation with tool calls', async () => {
    const auth = await tokenFor('agent@northwind.test');
    const m = await request(app).get('/api/metrics?days=7').set('authorization', auth);
    expect(m.status).toBe(200);
    expect(m.body.daily).toHaveLength(7);
    expect((await request(app).get('/api/metrics?days=5').set('authorization', auth)).status).toBe(400);

    const list = await request(app).get('/api/conversations?status=handoff').set('authorization', auth);
    expect(list.body.length).toBeGreaterThan(0);
    expect(list.body.every((c: { status: string }) => c.status === 'handoff')).toBe(true);
    expect((await request(app).get('/api/conversations?status=bogus').set('authorization', auth)).status).toBe(400);

    const one = await request(app).get(`/api/conversations/${list.body[0].id}`).set('authorization', auth);
    expect(one.body.messages.some((x: { role: string }) => x.role === 'tool')).toBe(true);
    expect((await request(app).get('/api/conversations/nope').set('authorization', auth)).status).toBe(404);
  });

  it('runs the agent over HTTP and queues refunds for approval', async () => {
    const auth = await tokenFor('agent@northwind.test');
    const customer = service.store.customers[0];
    const order = service.store.ordersFor(customer.email).find((o) => o.status === 'shipped' || o.status === 'delivered')!;
    order.status = 'delivered';
    order.deliveredAt = '2026-11-28T10:00:00.000Z';
    for (const r of service.store.refunds) if (r.orderId === order.id) r.status = 'rejected';

    const start = await request(app).post('/api/conversations').set('authorization', auth).send({ customerEmail: customer.email, message: `Where is ${order.id}?` });
    expect(start.status).toBe(201);
    expect(start.body.turn.toolCalls[0].name).toBe('lookup_order');

    const next = await request(app).post(`/api/conversations/${start.body.conversation.id}/messages`).set('authorization', auth).send({ text: 'It arrived damaged, I want a refund' });
    expect(next.body.turn.status).toBe('pending_approval');

    const pending = await request(app).get('/api/refunds?status=pending').set('authorization', auth);
    const mine = pending.body.find((r: { orderId: string }) => r.orderId === order.id);
    expect(mine).toMatchObject({ customerName: customer.name, status: 'pending' });

    // agents can see the queue but not decide
    expect((await request(app).post(`/api/refunds/${mine.id}/decision`).set('authorization', auth).send({ decision: 'approve' })).status).toBe(403);

    const sup = await tokenFor('supervisor@northwind.test');
    expect((await request(app).post(`/api/refunds/${mine.id}/decision`).set('authorization', sup).send({ decision: 'maybe' })).status).toBe(400);
    const ok = await request(app).post(`/api/refunds/${mine.id}/decision`).set('authorization', sup).send({ decision: 'approve' });
    expect(ok.body).toMatchObject({ status: 'approved', decidedBy: 'Priya Shah' });
    expect((await request(app).post(`/api/refunds/${mine.id}/decision`).set('authorization', sup).send({ decision: 'approve' })).status).toBe(409);
  });

  it('validates input and rate-limits chat', async () => {
    const auth = await tokenFor('agent@northwind.test');
    expect((await request(app).post('/api/conversations').set('authorization', auth).send({ customerEmail: 'nobody@x.y', message: 'hi' })).status).toBe(400);
    expect((await request(app).post('/api/conversations').set('authorization', auth).set('content-type', 'application/json').send('{bad')).status).toBe(400);
    // the unknown-customer request above counts towards the limit of 5 per minute (the malformed one never reaches it)
    const email = service.store.customers[1].email;
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await request(app).post('/api/conversations').set('authorization', auth).send({ customerEmail: email, message: 'hello' })).status);
    expect(codes).toEqual([201, 201, 201, 201, 429]);
  });

  it('lets the team reply and resolve', async () => {
    const auth = await tokenFor('agent@northwind.test');
    const [handoff] = service.listConversations({ status: 'handoff' });
    const reply = await request(app).post(`/api/conversations/${handoff.id}/replies`).set('authorization', auth).send({ text: 'On it!' });
    expect(reply.body.messages.at(-1)).toMatchObject({ role: 'human', content: 'On it!\n— Alex Morgan' });
    const done = await request(app).post(`/api/conversations/${handoff.id}/resolve`).set('authorization', auth);
    expect(done.body).toMatchObject({ status: 'resolved', resolvedBy: 'human' });
  });
});
