import { BookingApi, Session } from './client';
import { ApiError, Booking } from './types';

/**
 * REST implementation of the same contract. Expected endpoints:
 *
 *   POST   /auth/login                 {email, password} -> {user, token}
 *   GET    /services                   -> Service[]
 *   GET    /staff                      -> StaffMember[]
 *   GET    /me/bookings                -> Booking[]
 *   GET    /availability/busy?from&to  -> {id, staffId, startsAt, durationMin, status}[]
 *   POST   /bookings                   NewBooking -> Booking   (409 when the slot is taken)
 *   POST   /bookings/:id/cancel        -> Booking
 *   POST   /bookings/:id/reschedule    {staffId, startsAt} -> Booking
 */
export function createRestApi(
  baseUrl: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): BookingApi {
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const doFetch = opts.fetchImpl ?? fetch;
  let token: string | null = null;
  const root = baseUrl.replace(/\/+$/, '');

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await doFetch(`${root}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch {
      throw new ApiError('No connection. Showing saved data where possible.', 'network');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      let message = `Request failed (${res.status}).`;
      try {
        const data = (await res.json()) as { message?: string };
        if (data?.message) message = data.message;
      } catch {
        // non-JSON error body
      }
      const code =
        res.status === 401 || res.status === 403
          ? 'unauthorized'
          : res.status === 404
            ? 'not_found'
            : res.status === 409
              ? 'conflict'
              : 'invalid';
      throw new ApiError(message, code);
    }
    return (await res.json()) as T;
  }

  return {
    restoreSession(session) {
      token = session.token;
    },
    signOut() {
      token = null;
    },
    async signIn(email, password) {
      const session = await request<Session>('POST', '/auth/login', { email, password });
      token = session.token;
      return session;
    },
    listServices: () => request('GET', '/services'),
    listStaff: () => request('GET', '/staff'),
    listMyBookings: () => request<Booking[]>('GET', '/me/bookings'),
    listBusy: (from, to) =>
      request('GET', `/availability/busy?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    createBooking: (input) => request('POST', '/bookings', input),
    cancelBooking: (id) => request('POST', `/bookings/${encodeURIComponent(id)}/cancel`),
    rescheduleBooking: (id, change) => request('POST', `/bookings/${encodeURIComponent(id)}/reschedule`, change),
  };
}
