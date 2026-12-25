import AsyncStorage from '@react-native-async-storage/async-storage';
import { createMockApi, generateBusyBlocks } from '../src/api/mockApi';
import { ApiError } from '../src/api/types';
import { STAFF } from '../src/data/seed';

// Tuesday 2 March 2027, 08:00. Amara works Tue 9:00-19:00; signature haircut is 45 min.
const NOW = new Date(2027, 2, 2, 8, 0);
const at = (day: number, hour: number, minute = 0) => new Date(2027, 2, day, hour, minute).toISOString();

const make = (persist = false) => createMockApi({ latencyMs: 0, now: () => NOW, busyBlocks: false, persist });

async function signedIn(persist = false) {
  const api = make(persist);
  await api.signIn('sara.malik@example.com', 'demo1234');
  return api;
}

const expectCode = async (p: Promise<unknown>, code: ApiError['code']) => {
  await expect(p).rejects.toBeInstanceOf(ApiError);
  await expect(p).rejects.toMatchObject({ code });
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('mock API: auth and catalogue', () => {
  it('signs in with any valid email and builds a display name', async () => {
    const api = make();
    const s = await api.signIn('  Sara.Malik@Example.com ', 'demo1234');
    expect(s.user).toMatchObject({ name: 'Sara Malik', email: 'sara.malik@example.com' });
    expect(s.token).toMatch(/^mock\./);
  });

  it('rejects a bad email or short password', async () => {
    await expectCode(make().signIn('not-an-email', 'demo1234'), 'unauthorized');
    await expectCode(make().signIn('a@b.co', '123'), 'unauthorized');
  });

  it('returns services and staff', async () => {
    const api = make();
    expect((await api.listServices()).length).toBeGreaterThan(5);
    expect((await api.listStaff()).map((s) => s.id)).toContain('st-amara');
  });

  it('requires a session to book, and restoreSession/signOut toggle it', async () => {
    const api = make();
    await expectCode(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 10) }),
      'unauthorized',
    );
    api.restoreSession({ token: 't', user: { id: 'u', name: 'U', email: 'u@x.io' } });
    await expect(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 10) }),
    ).resolves.toBeTruthy();
    api.signOut();
    await expectCode(api.cancelBooking('x'), 'unauthorized');
  });
});

describe('mock API: booking rules', () => {
  it('creates a booking with the service price and duration', async () => {
    const api = await signedIn();
    const b = await api.createBooking({
      serviceId: 'sv-cut',
      staffId: 'st-amara',
      startsAt: at(2, 10),
      notes: '  window seat ',
    });
    expect(b).toMatchObject({ status: 'confirmed', durationMin: 45, priceCents: 4500, notes: 'window seat' });
    expect(await api.listMyBookings()).toHaveLength(1);
  });

  it('refuses double booking the same person, including the buffer', async () => {
    const api = await signedIn();
    await api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 10) });
    await expectCode(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 10, 30) }),
      'conflict',
    );
    // 10:45 is inside the 10 minute clean-up buffer.
    await expectCode(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 10, 45) }),
      'conflict',
    );
    await expect(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 11) }),
    ).resolves.toBeTruthy();
  });

  it('validates service, staff, time and working hours', async () => {
    const api = await signedIn();
    await expectCode(api.createBooking({ serviceId: 'nope', staffId: 'st-amara', startsAt: at(2, 10) }), 'not_found');
    await expectCode(api.createBooking({ serviceId: 'sv-cut', staffId: 'st-lena', startsAt: at(2, 10) }), 'invalid');
    await expectCode(api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(1, 10) }), 'invalid');
    await expectCode(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 18, 30) }),
      'invalid',
    );
    await expectCode(api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(8, 10) }), 'invalid'); // Monday
  });

  it('cancels a booking and frees the time', async () => {
    const api = await signedIn();
    const b = await api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(3, 10) });
    const c = await api.cancelBooking(b.id);
    expect(c.status).toBe('cancelled');
    await expectCode(api.cancelBooking(b.id), 'invalid');
    await expectCode(api.cancelBooking('missing'), 'not_found');
    await expect(
      api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(3, 10) }),
    ).resolves.toBeTruthy();
  });

  it('blocks changes inside the 12 hour cut-off', async () => {
    const api = await signedIn();
    const soon = await api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(2, 11) });
    await expectCode(api.cancelBooking(soon.id), 'invalid');
    await expectCode(api.rescheduleBooking(soon.id, { staffId: 'st-amara', startsAt: at(3, 11) }), 'invalid');
  });

  it('reschedules to a free time, and may overlap its own old slot', async () => {
    const api = await signedIn();
    const b = await api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(3, 10) });
    const moved = await api.rescheduleBooking(b.id, { staffId: 'st-amara', startsAt: at(3, 10, 15) });
    expect(new Date(moved.startsAt).getMinutes()).toBe(15);
    const other = await api.createBooking({ serviceId: 'sv-cut', staffId: 'st-jonas', startsAt: at(4, 13) });
    await expectCode(api.rescheduleBooking(b.id, { staffId: 'st-jonas', startsAt: at(4, 13) }), 'conflict');
    await api.cancelBooking(other.id);
    await expectCode(api.rescheduleBooking(other.id, { staffId: 'st-jonas', startsAt: at(4, 14) }), 'invalid');
    await expectCode(api.rescheduleBooking('missing', { staffId: 'st-jonas', startsAt: at(4, 14) }), 'not_found');
  });

  it('persists bookings to device storage when enabled', async () => {
    const api = await signedIn(true);
    await api.createBooking({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: at(3, 10) });
    const fresh = createMockApi({ latencyMs: 0, now: () => NOW, busyBlocks: false });
    expect(await fresh.listMyBookings()).toHaveLength(1);
  });
});

describe('busy blocks', () => {
  it('are deterministic, inside working hours and filterable by range', async () => {
    const a = generateBusyBlocks(STAFF, NOW, 7);
    const b = generateBusyBlocks(STAFF, NOW, 7);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(10);
    for (const blk of a) {
      const start = new Date(blk.startsAt);
      expect(start.getHours()).toBeGreaterThanOrEqual(9);
      expect(start.getDay()).not.toBe(1); // nobody works Mondays
    }
    const api = createMockApi({ latencyMs: 0, now: () => NOW, persist: false });
    const today = await api.listBusy(new Date(2027, 2, 2).toISOString(), new Date(2027, 2, 3).toISOString());
    expect(today.length).toBeGreaterThan(0);
    expect(today.every((x) => new Date(x.startsAt).getDate() === 2)).toBe(true);
  });
});
