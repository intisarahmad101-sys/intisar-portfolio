import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ForbiddenError } from '../core/approvals.js';
import { SupportService, ValidationError } from '../core/service.js';
import { ConflictError, NotFoundError } from '../core/store.js';
import { issueToken, login, requireAuth } from './auth.js';

export interface AppOptions {
  service: SupportService;
  authSecret: string;
  staticDir?: string;
  /** Messages per minute per client on the chat endpoints. */
  chatRateLimit?: number;
}

function rateLimiter(limit: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.user?.id ?? req.ip ?? 'anon';
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { count: 1, reset: now + 60_000 });
    else if (++h.count > limit) return res.status(429).json({ error: 'Too many messages, try again in a minute' });
    next();
  };
}

export function createApp({ service, authSecret, staticDir, chatRateLimit = 30 }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    next();
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true, provider: service.provider.name }));

  app.post('/api/auth/login', (req, res) => {
    const user = login(req.body?.email, req.body?.password);
    if (!user) return res.status(401).json({ error: 'Email or password is incorrect' });
    res.json({ token: issueToken(user, authSecret), user });
  });

  const api = express.Router();
  api.use(requireAuth(authSecret));
  const limited = rateLimiter(chatRateLimit);

  api.get('/me', (req, res) => res.json({ user: req.user, provider: service.provider.name }));
  api.get('/metrics', (req, res) => res.json(service.metrics(Number(req.query.days ?? 14))));
  api.get('/customers', (_req, res) => res.json(service.customers()));
  api.get('/conversations', (req, res) =>
    res.json(service.listConversations({ status: req.query.status as string | undefined, q: req.query.q as string | undefined })),
  );
  api.get('/conversations/:id', (req, res) => res.json(service.conversation(String(req.params.id))));
  api.post('/conversations', limited, async (req, res) => res.status(201).json(await service.startConversation(req.body ?? {})));
  api.post('/conversations/:id/messages', limited, async (req, res) => res.json(await service.sendMessage(String(req.params.id), req.body?.text)));
  api.post('/conversations/:id/replies', (req, res) => res.json(service.reply(String(req.params.id), req.user!, req.body?.text)));
  api.post('/conversations/:id/resolve', (req, res) => res.json(service.resolve(String(req.params.id))));
  api.get('/refunds', (req, res) => res.json(service.refunds(req.query.status as string | undefined)));
  api.post('/refunds/:id/decision', (req, res) => res.json(service.decide(String(req.params.id), req.user!, req.body?.decision, req.body?.note)));
  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  if (staticDir && existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    if (err instanceof ForbiddenError) return res.status(403).json({ error: err.message });
    if (err instanceof NotFoundError) return res.status(404).json({ error: err.message });
    if (err instanceof ConflictError) return res.status(409).json({ error: err.message });
    if ((err as { type?: string }).type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });
  return app;
}
