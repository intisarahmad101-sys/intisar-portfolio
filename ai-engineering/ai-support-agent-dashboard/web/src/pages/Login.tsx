import { type FormEvent, useState } from 'react';
import { api, IS_DEMO, type Session } from '../api';

const ACCOUNTS = [
  { email: 'supervisor@northwind.test', label: 'Supervisor', hint: 'can approve refunds' },
  { email: 'agent@northwind.test', label: 'Support agent', hint: 'read and reply' },
];

export function Login({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
  const [email, setEmail] = useState(ACCOUNTS[0].email);
  const [password, setPassword] = useState('demo');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await api.login(email, password));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="panel login-card" onSubmit={submit} aria-labelledby="login-title">
        <div>
          <h1 id="login-title">Support Agent Console</h1>
          <p className="muted">Northwind Goods is a fictional store. All customers, orders and conversations are demo data.</p>
        </div>
        <div className="quick" role="group" aria-label="Demo accounts">
          {ACCOUNTS.map((a) => (
            <button type="button" key={a.email} className="btn" aria-pressed={email === a.email} onClick={() => setEmail(a.email)} style={{ flexDirection: 'column', alignItems: 'flex-start', padding: '8px 12px', minHeight: 56 }}>
              <span>{a.label}</span>
              <span className="small muted">{a.hint}</span>
            </button>
          ))}
        </div>
        <label className="field">
          Email
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <div className="error-box" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy} style={{ justifyContent: 'center', minHeight: 44 }}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="small muted" style={{ margin: 0 }}>
          Demo password for both accounts: <code>demo</code>. {IS_DEMO ? 'This static demo runs entirely in your browser.' : 'Auth is a stub; plug in your identity provider.'}
        </p>
      </form>
    </div>
  );
}
