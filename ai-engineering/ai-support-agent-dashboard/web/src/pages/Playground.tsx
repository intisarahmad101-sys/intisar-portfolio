import { type FormEvent, useState } from 'react';
import type { Channel, Conversation } from '../../../src/core/types';
import { api } from '../api';
import { Transcript } from '../components/Transcript';
import { STATUS_LABEL, useAsync } from '../lib';

const EXAMPLES = ['Where is my order?', 'How long does shipping take?', 'I want a refund, it arrived damaged', 'Can I talk to a person?'];

export function Playground({ onChange }: { onChange: () => void }) {
  const customers = useAsync(() => api.customers(), []);
  const [email, setEmail] = useState('');
  const [channel, setChannel] = useState<Channel>('chat');
  const [text, setText] = useState('');
  const [conv, setConv] = useState<Conversation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const customerEmail = email || customers.data?.[0]?.email || '';

  async function send(e?: FormEvent, message = text) {
    e?.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    setError('');
    try {
      const r = conv ? await api.sendMessage(conv.id, message) : await api.startConversation({ customerEmail, channel, message });
      setConv(r.conversation);
      setText('');
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="split">
      <section className="panel" aria-label="Chat with the agent">
        <div className="detail-head">
          <div>
            <h2>Chat as a customer</h2>
            <div className="small muted">The agent sees only this customer's orders. Refunds go to the approvals queue.</div>
          </div>
          {conv && <span className={`badge ${conv.status}`}>{STATUS_LABEL[conv.status]}</span>}
        </div>
        {conv ? <Transcript messages={conv.messages} customerName={conv.customer.name} /> : <div className="empty">Pick a customer, then send a message or try an example.</div>}
        {error && <div className="error-box" role="alert" style={{ margin: '0 24px 12px' }}>{error}</div>}
        <form className="composer" onSubmit={send}>
          <label className="sr-only" htmlFor="msg">Message</label>
          <input id="msg" className="input" placeholder="Type a customer message…" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
          <button className="btn primary" disabled={busy || !text.trim() || !customerEmail}>{busy ? 'Sending…' : 'Send'}</button>
        </form>
      </section>
      <section className="panel" aria-label="Setup">
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label className="field">
            Customer
            <select className="select" value={customerEmail} disabled={Boolean(conv)} onChange={(e) => setEmail(e.target.value)}>
              {customers.data?.map((c) => <option key={c.id} value={c.email}>{c.name} ({c.email})</option>)}
            </select>
          </label>
          <label className="field">
            Channel
            <select className="select" value={channel} disabled={Boolean(conv)} onChange={(e) => setChannel(e.target.value as Channel)}>
              <option value="chat">Website chat</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </label>
          <div>
            <div className="field" style={{ marginBottom: 8 }}>Examples</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {EXAMPLES.map((x) => (
                <button key={x} className="btn" disabled={busy || !customerEmail} onClick={() => send(undefined, x)}>{x}</button>
              ))}
            </div>
          </div>
          {conv && (
            <button className="btn" onClick={() => setConv(null)}>Start a new conversation</button>
          )}
        </div>
      </section>
    </div>
  );
}
