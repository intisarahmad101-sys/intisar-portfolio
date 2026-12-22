import { useId, useRef, useState } from 'react';

export interface Series {
  key: string;
  label: string;
  color: string;
}

/** Multi-line time chart: one y-axis, direct end labels + legend, crosshair tooltip, optional table view. */
export function LineChart({ data, series, xKey, height = 260 }: { data: Record<string, number | string>[]; series: Series[]; xKey: string; height?: number }) {
  const W = 720;
  const H = height;
  const m = { top: 12, right: 96, bottom: 28, left: 36 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const titleId = useId();

  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]))));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => m.left + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => m.top + ih - (v / top) * ih;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const label = (d: Record<string, number | string>) => new Date(String(d[xKey]) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

  // spread end labels so they never overlap
  const ends = series
    .map((s) => ({ s, y: y(Number(data[data.length - 1]?.[s.key] ?? 0)) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - m.left) / iw) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  return (
    <div className="chart">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 12, flexWrap: 'wrap' }}>
        <div className="legend" aria-hidden="true">
          {series.map((s) => (
            <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>
          ))}
        </div>
        <button className="btn link small" onClick={() => setTable((t) => !t)} aria-pressed={table}>
          {table ? 'Show chart' : 'View as table'}
        </button>
      </div>
      {table ? (
        <div className="table-scroll" style={{ maxHeight: H }}>
          <table className="data">
            <thead>
              <tr><th>Date</th>{series.map((s) => <th key={s.key} className="num">{s.label}</th>)}</tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={String(d[xKey])} style={{ cursor: 'default' }}><td>{label(d)}</td>{series.map((s) => <td key={s.key} className="num">{d[s.key]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            <title id={titleId}>{`Daily ${series.map((s) => s.label.toLowerCase()).join(', ')}`}</title>
            <g className="grid">
              {ticks.map((t) => <line key={t} x1={m.left} x2={m.left + iw} y1={y(t)} y2={y(t)} />)}
            </g>
            <g className="axis">
              {ticks.map((t) => <text key={t} x={m.left - 8} y={y(t) + 4} textAnchor="end">{t}</text>)}
              {data.map((d, i) => (i % Math.ceil(data.length / 7) === 0 || i === data.length - 1) && (
                <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{label(d)}</text>
              ))}
            </g>
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + ih} stroke="var(--text-3)" strokeDasharray="3 3" />}
            {series.map((s) => (
              <g key={s.key}>
                <path d={data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Number(d[s.key])).toFixed(1)}`).join('')} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {hover !== null && <circle cx={x(hover)} cy={y(Number(data[hover][s.key]))} r={4.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />}
              </g>
            ))}
            {ends.map(({ s, y: ly }) => (
              <text key={s.key} className="end-label" x={m.left + iw + 8} y={ly + 4}>{s.label} {data[data.length - 1]?.[s.key]}</text>
            ))}
          </svg>
          {hover !== null && (
            <div className="tooltip" style={{ left: `calc(${(x(hover) / W) * 100}% + ${x(hover) > W * 0.6 ? -170 : 12}px)`, top: 40 }} role="status">
              <b>{label(data[hover])}</b>
              {series.map((s) => (
                <div key={s.key}><span><i style={{ background: s.color }} />{s.label}</span><strong>{data[hover][s.key]}</strong></div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Ranked horizontal bars for a single series: label left, value right, no legend needed. */
export function BarList({ items, format = String }: { items: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <div className="empty">Nothing in this period.</div>;
  return (
    <div className="barlist">
      {items.map((i) => (
        <div className="barlist-row" key={i.label} title={`${i.label}: ${format(i.value)}`}>
          <span>{i.label}</span>
          <span className="num">{format(i.value)}</span>
          <div className="barlist-track" aria-hidden="true"><div className="barlist-fill" style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
