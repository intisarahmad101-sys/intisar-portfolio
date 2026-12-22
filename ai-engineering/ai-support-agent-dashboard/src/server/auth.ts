import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { DEMO_USERS } from '../core/seed.js';
import type { User } from '../core/types.js';

/**
 * Auth stub: two demo users and a signed, expiring token (HMAC-SHA256, JWT-like).
 * Replace `login` with your identity provider (Auth0, Entra ID, Clerk, Supabase) and keep `requireAuth`.
 */
const TTL_SECONDS = 8 * 3600;

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export function issueToken(user: User, secret: string, nowSec = Math.floor(Date.now() / 1000)): string {
  const body = b64(JSON.stringify({ sub: user.id, role: user.role, exp: nowSec + TTL_SECONDS }));
  return `${body}.${sign(body, secret)}`;
}

export function verifyToken(token: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): User | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString()) as { sub: string; exp: number };
    if (claims.exp < nowSec) return null;
    const u = DEMO_USERS.find((x) => x.id === claims.sub);
    return u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null;
  } catch {
    return null;
  }
}

export function login(email: string, password: string): User | null {
  const u = DEMO_USERS.find((x) => x.email.toLowerCase() === String(email ?? '').toLowerCase());
  if (!u) return null;
  const a = Buffer.from(String(password ?? ''));
  const b = Buffer.from(u.password);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
  }
}

export function requireAuth(secret: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.get('authorization') ?? '';
    const user = header.startsWith('Bearer ') ? verifyToken(header.slice(7), secret) : null;
    if (!user) return res.status(401).json({ error: 'Sign in required' });
    req.user = user;
    next();
  };
}
