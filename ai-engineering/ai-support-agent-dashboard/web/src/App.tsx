import { useCallback, useEffect, useState } from 'react';
import type { User } from '../../src/core/types';
import { api, ApiError, IS_DEMO, saveToken, savedToken } from './api';
import { useHashRoute } from './lib';
import { Approvals } from './pages/Approvals';
import { Conversations } from './pages/Conversations';
import { Login } from './pages/Login';
import { Overview } from './pages/Overview';
import { Playground } from './pages/Playground';

const PAGES = [
  { id: 'overview', label: 'Overview' },
  { id: 'conversations', label: 'Conversations' },
  { id: 'approvals', label: 'Refund approvals' },
  { id: 'playground', label: 'Try the agent' },
] as const;

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [provider, setProvider] = useState('');
  const [checking, setChecking] = useState(Boolean(savedToken()));
  const [pending, setPending] = useState(0);
  const [page, id] = useHashRoute();

  useEffect(() => {
    if (!savedToken()) return;
    api
      .me()
      .then((r) => {
        setUser(r.user);
        setProvider(r.provider);
      })
      .catch(() => saveToken(null))
      .finally(() => setChecking(false));
  }, []);

  const refreshPending = useCallback(() => {
    api.refunds('pending').then((r) => setPending(r.length), (e) => e instanceof ApiError && e.status === 401 && signOut());
  }, []);
  useEffect(() => {
    if (user) refreshPending();
  }, [user, page, refreshPending]);

  function signOut() {
    saveToken(null);
    setUser(null);
  }

  if (checking) return <div className="login" aria-busy="true"><div className="skeleton" style={{ width: 320, height: 200 }} /></div>;
  if (!user) {
    return (
      <Login
        onSignedIn={(s) => {
          saveToken(s.token);
          setUser(s.user);
          api.me().then((r) => setProvider(r.provider)).catch(() => undefined);
          if (!window.location.hash) window.location.hash = '#/overview';
        }}
      />
    );
  }

  const current = PAGES.find((p) => p.id === page) ?? PAGES[0];
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">N</span>
          <span>Northwind Support</span>
        </div>
        <nav className="nav" aria-label="Main">
          {PAGES.map((p) => (
            <a key={p.id} href={`#/${p.id}`} aria-current={p.id === current.id ? 'page' : undefined}>
              {p.label}
              {p.id === 'approvals' && pending > 0 && <span className="count" aria-label={`${pending} pending`}>{pending}</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-foot">
          <strong>{user.name}</strong>
          {user.role === 'supervisor' ? 'Supervisor' : 'Support agent'} · <button className="btn link small" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <h1>{current.label}</h1>
          <div className="topbar-right">
            <span title="LLM provider in use">Model: {provider || '…'}</span>
            {IS_DEMO && <span className="badge open">Demo data, resets on reload</span>}
          </div>
        </header>
        <main className="content">
          {current.id === 'overview' && <Overview />}
          {current.id === 'conversations' && <Conversations selectedId={id} user={user} onChange={refreshPending} />}
          {current.id === 'approvals' && <Approvals user={user} onChange={refreshPending} />}
          {current.id === 'playground' && <Playground onChange={refreshPending} />}
        </main>
      </div>
    </div>
  );
}
