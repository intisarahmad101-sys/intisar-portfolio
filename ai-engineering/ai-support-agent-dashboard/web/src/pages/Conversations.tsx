import { useMemo, useState } from 'react';
import type { ConversationSummary, User } from '../../../src/core/types';
import { api } from '../api';
import { Transcript } from '../components/Transcript';
import { fmtWhen, STATUS_LABEL, useAsync } from '../lib';

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'handoff', label: 'With a person' },
  { id: 'pending_approval', label: 'Awaiting approval' },
  { id: 'open', label: 'Open' },
  { id: 'resolved', label: 'Resolved' },
];

type SortKey = 'updatedAt' | 'customer' | 'toolCalls';

export function Conversations({ selectedId, user, onChange }: { selectedId?: string; user: User; onChange: () => void }) {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'updatedAt', dir: -1 });
  const list = useAsync(() => api.conversations({ status, q }), [status, q]);

  const rows = useMemo(() => {
    const val = (c: ConversationSummary) => (sort.key === 'customer' ? c.customer.name : sort.key === 'toolCalls' ? c.toolCalls : c.updatedAt);
    return [...(list.data ?? [])].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
  }, [list.data, sort]);

  const sortBtn = (key: SortKey, label: string) => (
    <button onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : -1 }))} aria-label={`Sort by ${label}`}>
      {label} {sort.key === key ? (sort.dir === 1 ? '↑' : '↓') : ''}
    </button>
  );

  return (
    <div className="split">
      <section className="panel" aria-label="Conversation list">
        <div className="toolbar">
          <label className="sr-only" htmlFor="conv-search">Search conversations</label>
          <input id="conv-search" className="input" type="search" placeholder="Search name, email, order, text…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tabs" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button key={f.id} aria-pressed={status === f.id} onClick={() => setStatus(f.id)}>{f.label}</button>
            ))}
          </div>
        </div>
        {list.error ? (
          <div className="panel-body"><div className="error-box" role="alert">{list.error.message}</div></div>
        ) : (
          <div className="table-scroll">
            <table className="data fixed">
              <colgroup>
                <col />
                <col style={{ width: 150 }} />
                <col style={{ width: 72 }} />
                <col style={{ width: 112 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{sortBtn('customer', 'Customer')}</th>
                  <th>Status</th>
                  <th className="num">{sortBtn('toolCalls', 'Tools')}</th>
                  <th className="num">{sortBtn('updatedAt', 'Updated')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr
                    key={c.id}
                    aria-selected={c.id === selectedId}
                    tabIndex={0}
                    onClick={() => (window.location.hash = `#/conversations/${c.id}`)}
                    onKeyDown={(e) => e.key === 'Enter' && (window.location.hash = `#/conversations/${c.id}`)}
                  >
                    <td>
                      <strong>{c.customer.name}</strong> <span className="muted small">· {c.channel}</span>
                      <div className="cell-sub">{c.subject}</div>
                    </td>
                    <td><span className={`badge ${c.status}`}>{STATUS_LABEL[c.status]}</span></td>
                    <td className="num">{c.toolCalls}</td>
                    <td className="num muted">{fmtWhen(c.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.loading && !list.data && <div className="panel-body"><div className="skeleton" style={{ height: 240 }} /></div>}
            {list.data && !rows.length && <div className="empty">No conversations match. Clear the search or pick another filter.</div>}
          </div>
        )}
      </section>
      <ConversationDetail key={selectedId} id={selectedId} user={user} onChange={() => { list.reload(); onChange(); }} />
    </div>
  );
}

function ConversationDetail({ id, user, onChange }: { id?: string; user: User; onChange: () => void }) {
  const conv = useAsync(() => (id ? api.conversation(id) : Promise.resolve(null)), [id]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!id) return <section className="panel"><div className="empty">Select a conversation to read the transcript and the agent's tool calls.</div></section>;
  if (conv.error) return <section className="panel"><div className="panel-body"><div className="error-box" role="alert">{conv.error.message}</div></div></section>;
  const c = conv.data;
  if (!c) return <section className="panel"><div className="panel-body"><div className="skeleton" style={{ height: 320 }} /></div></section>;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      setReply('');
      conv.reload();
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-label="Conversation detail">
      <div className="detail-head">
        <div>
          <h2>{c.customer.name}</h2>
          <div className="small muted">{c.customer.email} · {c.channel} · started {fmtWhen(c.createdAt)}</div>
          {c.handoffReason && <div className="small" style={{ marginTop: 4 }}>Handoff reason: <strong>{c.handoffReason}</strong></div>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`badge ${c.status}`}>{STATUS_LABEL[c.status]}</span>
          {c.status !== 'resolved' && <button className="btn" disabled={busy} onClick={() => act(() => api.resolve(c.id))}>Mark resolved</button>}
        </div>
      </div>
      <Transcript messages={c.messages} customerName={c.customer.name} />
      {error && <div className="error-box" role="alert" style={{ margin: '0 24px 12px' }}>{error}</div>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) act(() => api.reply(c.id, reply)); }}>
        <label className="sr-only" htmlFor="reply">Reply as {user.name}</label>
        <input id="reply" className="input" placeholder={`Reply as ${user.name} (support team)`} value={reply} onChange={(e) => setReply(e.target.value)} />
        <button className="btn primary" disabled={busy || !reply.trim()}>Send</button>
      </form>
    </section>
  );
}
