import type { Conversation, RefundRequest } from './types.js';

export interface Kpi {
  value: number | null;
  previous: number | null;
}

export interface DailyPoint {
  date: string;
  conversations: number;
  resolvedByAgent: number;
  handoffs: number;
}

export interface Metrics {
  rangeDays: number;
  generatedAt: string;
  kpis: {
    conversations: Kpi;
    automatedResolutionRate: Kpi;
    handoffRate: Kpi;
    medianFirstResponseSeconds: Kpi;
    csat: Kpi;
    refundsApproved: Kpi;
  };
  pendingApprovals: number;
  openHandoffs: number;
  daily: DailyPoint[];
  toolUsage: { name: string; count: number }[];
  handoffReasons: { reason: string; count: number }[];
  byChannel: { channel: string; count: number }[];
}

const DAY = 86_400_000;
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Definitions (the same ones shown as tooltips in the dashboard):
 * - automated resolution rate: conversations resolved without a human taking over, as a share of all conversations in the range
 *   (a refund that a supervisor approved still counts, because the agent did the work and a person only clicked approve)
 * - handoff rate: conversations that were handed to a human, as a share of all conversations
 * - first response: seconds from the customer's first message to the first reply
 */
function summarise(convs: Conversation[], refunds: RefundRequest[]) {
  const n = convs.length;
  const resolvedByAgent = convs.filter((c) => c.status === 'resolved' && c.resolvedBy === 'agent').length;
  const handoffs = convs.filter((c) => c.handoffReason).length;
  const frt = convs.map((c) => c.firstResponseSeconds).filter((x): x is number => x !== null);
  const csat = convs.map((c) => c.csat).filter((x): x is number => typeof x === 'number');
  return {
    conversations: n,
    automatedResolutionRate: n ? round((resolvedByAgent / n) * 100) : null,
    handoffRate: n ? round((handoffs / n) * 100) : null,
    medianFirstResponseSeconds: median(frt),
    csat: csat.length ? round(csat.reduce((a, b) => a + b, 0) / csat.length, 2) : null,
    refundsApproved: refunds.filter((r) => r.status === 'approved').reduce((s, r) => s + r.amount, 0),
  };
}

export function computeMetrics(conversations: Conversation[], refunds: RefundRequest[], now: string, rangeDays = 14): Metrics {
  const end = Date.parse(now);
  const start = end - rangeDays * DAY;
  const prevStart = start - rangeDays * DAY;
  const inRange = (iso: string, a: number, b: number) => {
    const t = Date.parse(iso);
    return t > a && t <= b;
  };
  const cur = conversations.filter((c) => inRange(c.createdAt, start, end));
  const prev = conversations.filter((c) => inRange(c.createdAt, prevStart, start));
  const curRefunds = refunds.filter((r) => r.decidedAt && inRange(r.decidedAt, start, end));
  const prevRefunds = refunds.filter((r) => r.decidedAt && inRange(r.decidedAt, prevStart, start));
  const a = summarise(cur, curRefunds);
  const b = summarise(prev, prevRefunds);
  const kpi = (k: keyof typeof a): Kpi => ({ value: a[k], previous: prev.length || k === 'refundsApproved' ? b[k] : null });

  const daily: DailyPoint[] = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    const dayStart = new Date(end - i * DAY);
    const date = dayStart.toISOString().slice(0, 10);
    const sameDay = cur.filter((c) => c.createdAt.slice(0, 10) === date);
    daily.push({
      date,
      conversations: sameDay.length,
      resolvedByAgent: sameDay.filter((c) => c.status === 'resolved' && c.resolvedBy === 'agent').length,
      handoffs: sameDay.filter((c) => c.handoffReason).length,
    });
  }

  const count = <T extends string>(xs: T[]) => {
    const m = new Map<T, number>();
    for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  };

  return {
    rangeDays,
    generatedAt: now,
    kpis: {
      conversations: kpi('conversations'),
      automatedResolutionRate: kpi('automatedResolutionRate'),
      handoffRate: kpi('handoffRate'),
      medianFirstResponseSeconds: kpi('medianFirstResponseSeconds'),
      csat: kpi('csat'),
      refundsApproved: kpi('refundsApproved'),
    },
    pendingApprovals: refunds.filter((r) => r.status === 'pending').length,
    openHandoffs: conversations.filter((c) => c.status === 'handoff').length,
    daily,
    toolUsage: count(cur.flatMap((c) => c.messages.filter((m) => m.tool).map((m) => m.tool!.name))).map(([name, n]) => ({ name, count: n })),
    handoffReasons: count(cur.filter((c) => c.handoffReason).map((c) => c.handoffReason!)).map(([reason, n]) => ({ reason, count: n })),
    byChannel: count(cur.map((c) => c.channel)).map(([channel, n]) => ({ channel, count: n })),
  };
}
