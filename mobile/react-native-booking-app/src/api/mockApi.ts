import { BUSINESS, SERVICES, STAFF } from '../data/seed';
import { addDays, atMinutes, startOfDay } from '../lib/dates';
import { canModifyBooking, isStaffFree, SlotBooking, workingWindow } from '../lib/slots';
import { readJSON, StorageKeys, writeJSON } from '../storage/storage';
import { BookingApi, Session } from './client';
import { ApiError, Booking, NewBooking, Service, StaffMember } from './types';

export interface MockApiOptions {
  latencyMs?: number;
  now?: () => Date;
  services?: Service[];
  staff?: StaffMember[];
  /** Persist the customer's bookings in AsyncStorage (on by default). */
  persist?: boolean;
  /** Generate other customers' bookings so the calendar looks realistic. */
  busyBlocks?: boolean;
}

const wait = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/** Small deterministic hash so demo busy times are stable between runs. */
function hash(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function generateBusyBlocks(staff: StaffMember[], from: Date, days: number): SlotBooking[] {
  const blocks: SlotBooking[] = [];
  const base = startOfDay(from);
  const epochDay = Math.floor(base.getTime() / 86_400_000);
  staff.forEach((member, si) => {
    for (let d = 0; d < days; d++) {
      const day = addDays(base, d);
      const window = workingWindow(member, day);
      if (!window) continue;
      const open = window.start.getHours() * 60 + window.start.getMinutes();
      const close = window.end.getHours() * 60 + window.end.getMinutes();
      const count = 2 + (hash(epochDay + d + si * 31) % 2);
      for (let k = 0; k < count; k++) {
        const r = hash((epochDay + d) * 7 + si * 131 + k * 17);
        const duration = [30, 45, 60][r % 3];
        const slots = Math.floor((close - open - duration) / 30);
        if (slots <= 0) continue;
        const start = open + (r % slots) * 30;
        blocks.push({
          id: `busy-${member.id}-${d}-${k}`,
          staffId: member.id,
          startsAt: atMinutes(day, start).toISOString(),
          durationMin: duration,
          status: 'confirmed',
        });
      }
    }
  });
  return blocks;
}

let idCounter = 0;
const newId = () => `bk-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

export function createMockApi(options: MockApiOptions = {}): BookingApi {
  const latency = options.latencyMs ?? 250;
  const now = options.now ?? (() => new Date());
  const services = options.services ?? SERVICES;
  const staff = options.staff ?? STAFF;
  const persist = options.persist ?? true;
  const busy = options.busyBlocks === false ? [] : generateBusyBlocks(staff, now(), 30);

  let bookings: Booking[] | null = null;
  let session: Session | null = null;

  async function load(): Promise<Booking[]> {
    if (bookings) return bookings;
    bookings = persist ? await readJSON<Booking[]>(StorageKeys.bookings, []) : [];
    return bookings;
  }

  async function save(next: Booking[]) {
    bookings = next;
    if (persist) await writeJSON(StorageKeys.bookings, next);
  }

  function requireSession() {
    if (!session) throw new ApiError('Please sign in again.', 'unauthorized');
  }

  async function ensureFree(staffId: string, startsAt: string, durationMin: number, ignoreId?: string) {
    const mine = await load();
    const all: SlotBooking[] = [...busy, ...mine];
    if (!isStaffFree(staffId, new Date(startsAt), durationMin, all, BUSINESS.bufferMin, ignoreId)) {
      throw new ApiError('That time was just taken. Please pick another slot.', 'conflict');
    }
  }

  function validateSlot(service: Service, staffId: string, startsAt: string) {
    const member = staff.find((s) => s.id === staffId);
    if (!member || !service.staffIds.includes(staffId)) {
      throw new ApiError('This team member does not offer that service.', 'invalid');
    }
    const start = new Date(startsAt);
    if (Number.isNaN(start.getTime()) || start.getTime() <= now().getTime()) {
      throw new ApiError('Please choose a time in the future.', 'invalid');
    }
    const window = workingWindow(member, start);
    const end = start.getTime() + service.durationMin * 60_000;
    if (!window || start < window.start || end > window.end.getTime()) {
      throw new ApiError(`${member.name} is not working at that time.`, 'invalid');
    }
  }

  return {
    restoreSession(saved) {
      session = saved;
    },

    signOut() {
      session = null;
    },

    async signIn(email, password) {
      await wait(latency);
      const cleaned = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned) || password.length < 6) {
        throw new ApiError('Check your email and password (at least 6 characters).', 'unauthorized');
      }
      const local = cleaned
        .split('@')[0]
        .replace(/[^a-z]+/g, ' ')
        .trim();
      const name = local ? local.replace(/\b\w/g, (c) => c.toUpperCase()) : 'Guest';
      session = { user: { id: `u-${cleaned}`, name, email: cleaned }, token: `mock.${newId()}` };
      return session;
    },

    async listServices() {
      await wait(latency);
      return services;
    },

    async listStaff() {
      await wait(latency);
      return staff;
    },

    async listMyBookings() {
      await wait(latency);
      return [...(await load())];
    },

    async listBusy(fromISO, toISO) {
      await wait(latency / 2);
      const from = new Date(fromISO).getTime();
      const to = new Date(toISO).getTime();
      return busy.filter((b) => {
        const t = new Date(b.startsAt).getTime();
        return t >= from && t < to;
      });
    },

    async createBooking(input: NewBooking) {
      await wait(latency);
      requireSession();
      const service = services.find((s) => s.id === input.serviceId);
      if (!service) throw new ApiError('Service not found.', 'not_found');
      validateSlot(service, input.staffId, input.startsAt);
      await ensureFree(input.staffId, input.startsAt, service.durationMin);
      const booking: Booking = {
        id: newId(),
        serviceId: service.id,
        staffId: input.staffId,
        startsAt: new Date(input.startsAt).toISOString(),
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        status: 'confirmed',
        notes: input.notes?.trim() || undefined,
        createdAt: now().toISOString(),
      };
      await save([...(await load()), booking]);
      return booking;
    },

    async cancelBooking(id) {
      await wait(latency);
      requireSession();
      const list = await load();
      const existing = list.find((b) => b.id === id);
      if (!existing) throw new ApiError('Booking not found.', 'not_found');
      if (existing.status !== 'confirmed') throw new ApiError('This booking is no longer active.', 'invalid');
      if (!canModifyBooking(existing.startsAt, now(), BUSINESS.cancellationHours)) {
        throw new ApiError(
          `Bookings can be cancelled up to ${BUSINESS.cancellationHours} hours before. Please call us.`,
          'invalid',
        );
      }
      const updated: Booking = { ...existing, status: 'cancelled' };
      await save(list.map((b) => (b.id === id ? updated : b)));
      return updated;
    },

    async rescheduleBooking(id, change) {
      await wait(latency);
      requireSession();
      const list = await load();
      const existing = list.find((b) => b.id === id);
      if (!existing) throw new ApiError('Booking not found.', 'not_found');
      if (existing.status !== 'confirmed') throw new ApiError('This booking is no longer active.', 'invalid');
      if (!canModifyBooking(existing.startsAt, now(), BUSINESS.cancellationHours)) {
        throw new ApiError(
          `Bookings can be moved up to ${BUSINESS.cancellationHours} hours before. Please call us.`,
          'invalid',
        );
      }
      const service = services.find((s) => s.id === existing.serviceId);
      if (!service) throw new ApiError('Service not found.', 'not_found');
      validateSlot(service, change.staffId, change.startsAt);
      await ensureFree(change.staffId, change.startsAt, existing.durationMin, id);
      const updated: Booking = {
        ...existing,
        staffId: change.staffId,
        startsAt: new Date(change.startsAt).toISOString(),
      };
      await save(list.map((b) => (b.id === id ? updated : b)));
      return updated;
    },
  };
}
