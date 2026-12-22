import type { TurnResult } from '../../src/core/agent';
import type { Metrics } from '../../src/core/metrics';
import type { RefundView, SupportService } from '../../src/core/service';
import type { Channel, Conversation, ConversationSummary, Customer, RefundRequest, User } from '../../src/core/types';

declare const __DEMO__: boolean;
export const IS_DEMO = typeof __DEMO__ !== 'undefined' && __DEMO__;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface Session {
  token: string;
  user: User;
}

export interface Api {
  readonly mode: 'live' | 'demo';
  login(email: string, password: string): Promise<Session>;
  me(): Promise<{ user: User; provider: string }>;
  metrics(days: number): Promise<Metrics>;
  conversations(filter: { status?: string; q?: string }): Promise<ConversationSummary[]>;
  conversation(id: string): Promise<Conversation>;
  customers(): Promise<Customer[]>;
  startConversation(input: { customerEmail: string; channel: Channel; message: string }): Promise<{ conversation: Conversation; turn: TurnResult }>;
  sendMessage(id: string, text: string): Promise<{ conversation: Conversation; turn: TurnResult }>;
  reply(id: string, text: string): Promise<Conversation>;
  resolve(id: string): Promise<Conversation>;
  refunds(status?: string): Promise<RefundView[]>;
  decide(id: string, decision: 'approve' | 'reject', note?: string): Promise<RefundRequest>;
}

const TOKEN_KEY = 'support-console-token';
export const savedToken = () => sessionStorage.getItem(TOKEN_KEY);
export const saveToken = (t: string | null) => (t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY));

/** Talks to the Express API. */
export class HttpApi implements Api {
  readonly mode = 'live' as const;

  private async req<T>(method: string, url: string, body?: unknown): Promise<T> {
    const token = savedToken();
    const res = await fetch(`./api${url}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
    return data as T;
  }

  login = (email: string, password: string) => this.req<Session>('POST', '/auth/login', { email, password });
  me = () => this.req<{ user: User; provider: string }>('GET', '/me');
  metrics = (days: number) => this.req<Metrics>('GET', `/metrics?days=${days}`);
  conversations = (f: { status?: string; q?: string }) => {
    const p = new URLSearchParams();
    if (f.status) p.set('status', f.status);
    if (f.q) p.set('q', f.q);
    return this.req<ConversationSummary[]>('GET', `/conversations?${p}`);
  };
  conversation = (id: string) => this.req<Conversation>('GET', `/conversations/${encodeURIComponent(id)}`);
  customers = () => this.req<Customer[]>('GET', '/customers');
  startConversation = (input: { customerEmail: string; channel: Channel; message: string }) =>
    this.req<{ conversation: Conversation; turn: TurnResult }>('POST', '/conversations', input);
  sendMessage = (id: string, text: string) => this.req<{ conversation: Conversation; turn: TurnResult }>('POST', `/conversations/${id}/messages`, { text });
  reply = (id: string, text: string) => this.req<Conversation>('POST', `/conversations/${id}/replies`, { text });
  resolve = (id: string) => this.req<Conversation>('POST', `/conversations/${id}/resolve`);
  refunds = (status?: string) => this.req<RefundView[]>('GET', `/refunds${status ? `?status=${status}` : ''}`);
  decide = (id: string, decision: 'approve' | 'reject', note?: string) => this.req<RefundRequest>('POST', `/refunds/${id}/decision`, { decision, note });
}

/**
 * Static demo: the same service, agent and seeded data run in the browser, so the dashboard works
 * on any static host with no backend. Data resets on reload.
 */
export class DemoApi implements Api {
  readonly mode = 'demo' as const;
  private service?: Promise<SupportService>;
  private users?: (User & { password: string })[];
  private errorStatus: [new (...a: never[]) => Error, number][] = [];

  private async svc(): Promise<SupportService> {
    this.service ??= (async () => {
      const [{ createDemoStore, DEMO_USERS }, { SupportService, ValidationError }, { OfflineProvider }, { ForbiddenError }, { NotFoundError, ConflictError }] =
        await Promise.all([
          import('../../src/core/seed'),
          import('../../src/core/service'),
          import('../../src/core/llm/offline'),
          import('../../src/core/approvals'),
          import('../../src/core/store'),
        ]);
      this.users = DEMO_USERS;
      this.errorStatus = [[ValidationError, 400], [ForbiddenError, 403], [NotFoundError, 404], [ConflictError, 409]];
      return new SupportService(await createDemoStore(), new OfflineProvider());
    })();
    return this.service;
  }

  private async user(): Promise<User> {
    await this.svc();
    const u = this.users!.find((x) => x.id === savedToken());
    if (!u) throw new ApiError('Sign in required', 401);
    return { id: u.id, name: u.name, email: u.email, role: u.role };
  }

  private async run<T>(fn: (s: SupportService, u: User) => T | Promise<T>): Promise<T> {
    const s = await this.svc();
    const u = await this.user();
    try {
      // structuredClone mimics a network boundary so React state never aliases the store
      return structuredClone(await fn(s, u));
    } catch (err) {
      const status = this.errorStatus.find(([cls]) => err instanceof cls)?.[1] ?? 500;
      throw new ApiError((err as Error).message, status);
    }
  }

  async login(email: string, password: string): Promise<Session> {
    await this.svc();
    const u = this.users!.find((x) => x.email.toLowerCase() === email.toLowerCase() && x.password === password);
    if (!u) throw new ApiError('Email or password is incorrect', 401);
    return { token: u.id, user: { id: u.id, name: u.name, email: u.email, role: u.role } };
  }

  me = () => this.run((s, user) => ({ user, provider: `${s.provider.name} (in-browser demo)` }));
  metrics = (days: number) => this.run((s) => s.metrics(days));
  conversations = (f: { status?: string; q?: string }) => this.run((s) => s.listConversations(f));
  conversation = (id: string) => this.run((s) => s.conversation(id));
  customers = () => this.run((s) => s.customers());
  startConversation = (input: { customerEmail: string; channel: Channel; message: string }) => this.run((s) => s.startConversation(input));
  sendMessage = (id: string, text: string) => this.run((s) => s.sendMessage(id, text));
  reply = (id: string, text: string) => this.run((s, u) => s.reply(id, u, text));
  resolve = (id: string) => this.run((s) => s.resolve(id));
  refunds = (status?: string) => this.run((s) => s.refunds(status));
  decide = (id: string, decision: 'approve' | 'reject', note?: string) => this.run((s, u) => s.decide(id, u, decision, note));
}

export const api: Api = IS_DEMO ? new DemoApi() : new HttpApi();
