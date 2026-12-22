import { useState } from 'react';
import type { Kpi } from '../../../src/core/metrics';
import { api } from '../api';
import { BarList, LineChart } from '../components/charts';
import { fmtDuration, fmtMoney, fmtWhen, TOOL_LABEL, useAsync } from '../lib';

interface CardDef {
  key: string;
  label: string;
  kpi: Kpi;
  format: (n: number) => string;
  /** null = neutral metric: show the change without calling it better or worse */
  higherIsBetter: boolean | null;
  help: string;
}

function KpiCard({ label, kpi, format, higherIsBetter, help, days }: CardDef & { days: number }) {
  const { value, previous } = kpi;
  let delta = null;
  if (value !== null && previous !== null && previous !== 0) {
    const pct = ((value - previous) / Math.abs(previous)) * 100;
    const flat = Math.abs(pct) < 1;
    const good = higherIsBetter === null ? null : higherIsBetter ? pct > 0 : pct < 0;
    const words = good === null ? (pct > 0 ? 'higher' : 'lower') : good ? 'better' : 'worse';
    delta = (
      <span className={`delta ${flat || good === null ? 'flat' : good ? 'good' : 'bad'}`}>
        <span aria-hidden="true">{flat ? '→' : pct > 0 ? '▲' : '▼'}</span>
        {flat ? 'No change' : `${Math.abs(pct).toFixed(0)}% ${words}`}
      </span>
    );
  }
  return (
    <div className="panel kpi" title={help}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value === null ? '—' : format(value)}</span>
      {delta ?? <span className="delta flat">No earlier data</span>}
      <span className="kpi-caption">vs previous {days} days</span>
    </div>
  );
}

export function Overview() {
  const [days, setDays] = useState(14);
  const metrics = useAsync(() => api.metrics(days), [days]);
  const pending = useAsync(() => api.refunds('pending'), []);
  const handoffs = useAsync(() => api.conversations({ status: 'handoff' }), []);

  if (metrics.error) return <div className="error-box" role="alert">Couldn't load metrics: {metrics.error.message}. <button className="btn link" onClick={metrics.reload}>Try again</button></div>;
  const m = metrics.data;

  const cards: CardDef[] = m
    ? [
        { key: 'c', label: 'Conversations', kpi: m.kpis.conversations, format: (n) => n.toLocaleString(), higherIsBetter: true, help: 'New conversations started in the period' },
        { key: 'r', label: 'Auto-resolved', kpi: m.kpis.automatedResolutionRate, format: (n) => `${n}%`, higherIsBetter: true, help: 'Resolved without a person taking over (supervisor refund approvals still count), as a share of all conversations' },
        { key: 'h', label: 'Handoff rate', kpi: m.kpis.handoffRate, format: (n) => `${n}%`, higherIsBetter: false, help: 'Share of conversations passed to a person' },
        { key: 'f', label: 'First response', kpi: m.kpis.medianFirstResponseSeconds, format: (n) => fmtDuration(n), higherIsBetter: false, help: "Median time from the customer's first message to the first reply" },
        { key: 's', label: 'CSAT', kpi: m.kpis.csat, format: (n) => `${n.toFixed(2)} / 5`, higherIsBetter: true, help: 'Average post-chat rating (customers who answered the survey)' },
        { key: 'a', label: 'Refunds approved', kpi: m.kpis.refundsApproved, format: (n) => fmtMoney(n), higherIsBetter: null, help: 'Total refund value approved by supervisors' },
      ]
    : [];

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <p className="muted" style={{ margin: 0 }}>How the support agent is doing, and what needs a person.</p>
        <div className="segmented" role="group" aria-label="Date range">
          {[7, 14, 28].map((d) => (
            <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>Last {d} days</button>
          ))}
        </div>
      </div>

      <section className="kpis" aria-label="Key numbers" aria-busy={metrics.loading}>
        {m ? cards.map((c) => <KpiCard {...c} key={c.key} days={days} />) : Array.from({ length: 6 }, (_, i) => <div key={i} className="panel skeleton" style={{ height: 122 }} />)}
      </section>

      <div className="grid-2">
        <section className="panel" aria-labelledby="trend-title">
          <div className="panel-head">
            <div>
              <h2 id="trend-title">Daily volume and outcomes</h2>
              <p>Conversations started per day, how many the agent resolved, and how many went to a person</p>
            </div>
          </div>
          <div className="panel-body">
            {m ? (
              <LineChart
                data={m.daily as unknown as Record<string, number | string>[]}
                xKey="date"
                series={[
                  { key: 'conversations', label: 'Conversations', color: 'var(--series-1)' },
                  { key: 'resolvedByAgent', label: 'Resolved by agent', color: 'var(--series-3)' },
                  { key: 'handoffs', label: 'Handoffs', color: 'var(--series-2)' },
                ]}
                height={300}
              />
            ) : (
              <div className="skeleton" style={{ height: 260 }} />
            )}
          </div>
        </section>

        <section className="panel" aria-labelledby="action-title">
          <div className="panel-head">
            <div>
              <h2 id="action-title">Needs action</h2>
              <p>{(pending.data?.length ?? 0) + (handoffs.data?.length ?? 0)} items waiting on a person</p>
            </div>
          </div>
          <div className="panel-body">
            <ul className="action-list">
              {pending.data?.map((r) => (
                <li key={r.id}>
                  <span>
                    <span className="badge pending_approval">Refund</span> {fmtMoney(r.amount, r.currency)} · {r.customerName}
                    <span className="cell-sub" style={{ display: 'block' }}>{r.orderId} · {fmtWhen(r.requestedAt)}</span>
                  </span>
                  <a className="btn" href="#/approvals">Review</a>
                </li>
              ))}
              {handoffs.data?.map((c) => (
                <li key={c.id}>
                  <span>
                    <span className="badge handoff">Handoff</span> {c.customer.name}
                    <span className="cell-sub" style={{ display: 'block' }}>{c.handoffReason} · {fmtWhen(c.updatedAt)}</span>
                  </span>
                  <a className="btn" href={`#/conversations/${c.id}`}>Open</a>
                </li>
              ))}
              {!pending.loading && !handoffs.loading && !pending.data?.length && !handoffs.data?.length && <li className="muted">All clear. Nothing is waiting on a person.</li>}
            </ul>
          </div>
        </section>
      </div>

      <div className="grid-even">
        <section className="panel" aria-labelledby="tools-title">
          <div className="panel-head"><div><h2 id="tools-title">Tool calls</h2><p>What the agent did to answer, in the selected period</p></div></div>
          <div className="panel-body">{m ? <BarList items={m.toolUsage.map((t) => ({ label: TOOL_LABEL[t.name] ?? t.name, value: t.count }))} /> : <div className="skeleton" style={{ height: 140 }} />}</div>
        </section>
        <section className="panel" aria-labelledby="reasons-title">
          <div className="panel-head"><div><h2 id="reasons-title">Why conversations reached a person</h2><p>Fix the top reason first: add an FAQ entry or a tool</p></div></div>
          <div className="panel-body">{m ? <BarList items={m.handoffReasons.map((r) => ({ label: r.reason, value: r.count }))} /> : <div className="skeleton" style={{ height: 140 }} />}</div>
        </section>
      </div>
    </>
  );
}
