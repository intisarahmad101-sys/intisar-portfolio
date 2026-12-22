import { useState } from 'react';
import type { User } from '../../../src/core/types';
import { api } from '../api';
import { fmtMoney, fmtWhen, STATUS_LABEL, useAsync } from '../lib';

export function Approvals({ user, onChange }: { user: User; onChange: () => void }) {
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const list = useAsync(() => api.refunds(tab), [tab]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const canDecide = user.role === 'supervisor';

  async function decide(id: string, decision: 'approve' | 'reject') {
    setBusy(id);
    setMessage(null);
    try {
      const r = await api.decide(id, decision, notes[id]);
      setMessage({ kind: 'ok', text: `Refund ${r.status} for ${r.orderId}. The customer has been told in the conversation.` });
      list.reload();
      onChange();
    } catch (e) {
      setMessage({ kind: 'err', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="notice">
        The agent can only <strong>request</strong> refunds. Nothing is paid until a supervisor approves it here.
        {!canDecide && ' You are signed in as a support agent, so you can review requests but not decide them.'}
      </div>
      {message && <div className={message.kind === 'ok' ? 'notice' : 'error-box'} role="status">{message.text}</div>}
      <section className="panel" aria-label="Refund requests">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Filter refunds">
            {(['pending', 'approved', 'rejected'] as const).map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{STATUS_LABEL[t]}</button>
            ))}
          </div>
        </div>
        {list.error && <div className="panel-body"><div className="error-box" role="alert">{list.error.message}</div></div>}
        {list.loading && !list.data && <div className="panel-body"><div className="skeleton" style={{ height: 160 }} /></div>}
        {list.data && !list.data.length && <div className="empty">{tab === 'pending' ? 'No refunds waiting for approval.' : `No ${tab} refunds yet.`}</div>}
        {list.data?.map((r) => (
          <article className="approval" key={r.id} aria-label={`Refund ${r.orderId}`}>
            <div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <h3>{r.customerName}</h3>
                <span className={`badge ${r.status}`}>{STATUS_LABEL[r.status]}</span>
              </div>
              <div className="amount">{fmtMoney(r.amount, r.currency)} <span className="small muted" style={{ fontWeight: 400 }}>of {fmtMoney(r.orderTotal, r.currency)} · {r.orderId} ({r.orderStatus})</span></div>
              <div className="small muted">{r.orderItems.join(', ')} · requested {fmtWhen(r.requestedAt)} · <a href={`#/conversations/${r.conversationId}`}>Open conversation</a></div>
              <p className="reason">“{r.reason}”</p>
              {r.decidedBy && <p className="small muted">Decided by {r.decidedBy} {r.decidedAt ? fmtWhen(r.decidedAt) : ''}{r.note ? ` · ${r.note}` : ''}</p>}
            </div>
            {r.status === 'pending' && (
              <div className="approval-actions">
                <label className="sr-only" htmlFor={`note-${r.id}`}>Note to customer (optional)</label>
                <input id={`note-${r.id}`} className="input" placeholder="Note (optional)" value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} disabled={!canDecide} />
                <button className="btn primary" disabled={!canDecide || busy === r.id} onClick={() => decide(r.id, 'approve')} title={canDecide ? undefined : 'Supervisor only'}>
                  Approve {fmtMoney(r.amount, r.currency)}
                </button>
                <button className="btn danger" disabled={!canDecide || busy === r.id} onClick={() => decide(r.id, 'reject')} title={canDecide ? undefined : 'Supervisor only'}>
                  Reject
                </button>
              </div>
            )}
          </article>
        ))}
      </section>
    </>
  );
}
