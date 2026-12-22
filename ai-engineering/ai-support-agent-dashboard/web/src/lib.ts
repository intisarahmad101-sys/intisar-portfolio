import { useCallback, useEffect, useState } from 'react';

export const fmtMoney = (n: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

export const fmtDuration = (s: number | null) => (s === null ? '—' : s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`);

export function fmtWhen(iso: string, now = Date.now()): string {
  const diff = (now - Date.parse(iso)) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  pending_approval: 'Awaiting approval',
  handoff: 'With a person',
  resolved: 'Resolved',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const TOOL_LABEL: Record<string, string> = {
  lookup_order: 'Order lookup',
  search_faq: 'FAQ search',
  request_refund: 'Refund request',
  handoff_to_human: 'Handoff to a person',
};

/** Minimal async loader with loading/error state and a reload function. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const run = useCallback(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (error: Error) => alive && setState({ error, loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(run, [run]);
  return { ...state, reload: run };
}

export function useHashRoute(): [string, string | undefined] {
  const read = () => {
    const [, page = 'overview', id] = window.location.hash.replace(/^#/, '').split('/');
    return [page || 'overview', id ? decodeURIComponent(id) : undefined] as [string, string | undefined];
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
