import { createRestApi } from '../src/api/restApi';
import { ApiError } from '../src/api/types';

function fakeFetch(status: number, body: unknown) {
  return jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
}

describe('REST API client', () => {
  it('signs in, then sends the bearer token on later calls', async () => {
    const f = fakeFetch(200, { token: 'abc', user: { id: '1', name: 'A', email: 'a@x.io' } });
    const api = createRestApi('https://api.example.test/', { fetchImpl: f as unknown as typeof fetch });
    await api.signIn('a@x.io', 'secret1');
    await api.listServices();
    const [url, init] = f.mock.calls[1];
    expect(url).toBe('https://api.example.test/services');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer abc');
    api.signOut();
    await api.listStaff();
    expect((f.mock.calls[2][1]!.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('builds the right paths and bodies', async () => {
    const f = fakeFetch(200, {});
    const api = createRestApi('https://api.example.test', { fetchImpl: f as unknown as typeof fetch });
    api.restoreSession({ token: 't', user: { id: '1', name: 'A', email: 'a@x.io' } });
    await api.listMyBookings();
    await api.listBusy('2027-03-02T00:00:00.000Z', '2027-03-03T00:00:00.000Z');
    await api.createBooking({ serviceId: 's', staffId: 'm', startsAt: 'x' });
    await api.cancelBooking('b/1');
    await api.rescheduleBooking('b1', { staffId: 'm', startsAt: 'y' });
    const urls = f.mock.calls.map((c) => c[0]);
    expect(urls).toEqual([
      'https://api.example.test/me/bookings',
      'https://api.example.test/availability/busy?from=2027-03-02T00%3A00%3A00.000Z&to=2027-03-03T00%3A00%3A00.000Z',
      'https://api.example.test/bookings',
      'https://api.example.test/bookings/b%2F1/cancel',
      'https://api.example.test/bookings/b1/reschedule',
    ]);
    expect(f.mock.calls[2][1]!.method).toBe('POST');
    expect(JSON.parse(String(f.mock.calls[4][1]!.body))).toEqual({ staffId: 'm', startsAt: 'y' });
  });

  it.each([
    [401, 'unauthorized'],
    [404, 'not_found'],
    [409, 'conflict'],
    [422, 'invalid'],
  ])('maps HTTP %i to %s and keeps the server message', async (status, code) => {
    const api = createRestApi('https://x.test', {
      fetchImpl: fakeFetch(status, { message: 'Server says no' }) as unknown as typeof fetch,
    });
    await expect(api.listServices()).rejects.toMatchObject({ code, message: 'Server says no' });
  });

  it('uses a generic message for non-JSON errors and reports network failures', async () => {
    const api = createRestApi('https://x.test', { fetchImpl: fakeFetch(500, '<html>') as unknown as typeof fetch });
    await expect(api.listServices()).rejects.toMatchObject({ message: 'Request failed (500).' });
    const down = createRestApi('https://x.test', {
      fetchImpl: jest.fn(async () => {
        throw new TypeError('Network request failed');
      }) as unknown as typeof fetch,
    });
    await expect(down.listServices()).rejects.toBeInstanceOf(ApiError);
    await expect(down.listServices()).rejects.toMatchObject({ code: 'network' });
  });
});
