import { Booking, StaffMember } from '../api/types';
import { addDays, addMinutes, atMinutes, formatTime, MINUTE_MS, startOfDay } from './dates';

export type SlotBooking = Pick<Booking, 'id' | 'staffId' | 'startsAt' | 'durationMin' | 'status'>;

export type SlotUnavailableReason = 'past' | 'booked';

export interface Slot {
  start: Date;
  label: string;
  /** Staff who can take this slot. Empty when the slot is unavailable. */
  staffIds: string[];
  available: boolean;
  reason?: SlotUnavailableReason;
}

export interface SlotOptions {
  date: Date;
  staff: StaffMember[];
  durationMin: number;
  bookings: SlotBooking[];
  now: Date;
  /** Minutes between candidate start times. */
  stepMin?: number;
  /** Clean-up time kept free after every appointment. */
  bufferMin?: number;
  /** Earliest bookable start, in minutes from now. */
  leadTimeMin?: number;
  /** Booking to ignore, used when rescheduling so it does not block its own time. */
  ignoreBookingId?: string;
}

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Working window for a staff member on a given day, or null on a day off. */
export function workingWindow(staff: StaffMember, day: Date): { start: Date; end: Date } | null {
  const hours = staff.hours[day.getDay()];
  if (!hours || hours.end <= hours.start) return null;
  return { start: atMinutes(day, hours.start), end: atMinutes(day, hours.end) };
}

/** True when the staff member has no active booking (plus buffer) overlapping the interval. */
export function isStaffFree(
  staffId: string,
  start: Date,
  durationMin: number,
  bookings: SlotBooking[],
  bufferMin = 0,
  ignoreBookingId?: string,
): boolean {
  const s = start.getTime();
  const e = s + (durationMin + bufferMin) * MINUTE_MS;
  return !bookings.some((b) => {
    if (b.staffId !== staffId || b.status !== 'confirmed' || b.id === ignoreBookingId) return false;
    const bs = new Date(b.startsAt).getTime();
    const be = bs + (b.durationMin + bufferMin) * MINUTE_MS;
    return overlaps(s, e, bs, be);
  });
}

/**
 * Candidate start times for one day across one or more staff members.
 *
 * A slot is shown when at least one listed staff member works at that time and the
 * whole service fits before their shift ends. It is available when that person has
 * no overlapping booking (including the buffer) and the start is past the lead time.
 */
export function generateSlots(opts: SlotOptions): Slot[] {
  const { date, staff, durationMin, bookings, now } = opts;
  const stepMin = opts.stepMin ?? 15;
  const bufferMin = opts.bufferMin ?? 0;
  const leadTimeMin = opts.leadTimeMin ?? 60;
  if (durationMin <= 0 || stepMin <= 0) return [];

  const earliest = addMinutes(now, leadTimeMin).getTime();
  const byStart = new Map<number, Slot>();

  for (const member of staff) {
    const window = workingWindow(member, date);
    if (!window) continue;
    for (let t = window.start; addMinutes(t, durationMin) <= window.end; t = addMinutes(t, stepMin)) {
      const key = t.getTime();
      let slot = byStart.get(key);
      if (!slot) {
        slot = { start: t, label: formatTime(t), staffIds: [], available: false };
        byStart.set(key, slot);
      }
      if (key < earliest) {
        slot.reason = 'past';
        continue;
      }
      if (isStaffFree(member.id, t, durationMin, bookings, bufferMin, opts.ignoreBookingId)) {
        slot.staffIds.push(member.id);
      } else if (!slot.reason) {
        slot.reason = 'booked';
      }
    }
  }

  return [...byStart.values()]
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((slot) =>
      slot.staffIds.length > 0
        ? { ...slot, available: true, reason: undefined }
        : { ...slot, available: false, reason: slot.reason ?? 'booked' },
    );
}

/** The next `count` calendar days (from today) on which any of the staff works. */
export function bookableDays(staff: StaffMember[], from: Date, count: number, horizonDays = 30): Date[] {
  const days: Date[] = [];
  const start = startOfDay(from);
  for (let i = 0; i < horizonDays && days.length < count; i++) {
    const day = addDays(start, i);
    if (staff.some((m) => workingWindow(m, day) !== null)) days.push(day);
  }
  return days;
}

/** Group slots into morning / afternoon / evening sections for display. */
export function groupSlots(slots: Slot[]): { title: string; slots: Slot[] }[] {
  const groups = [
    { title: 'Morning', slots: [] as Slot[] },
    { title: 'Afternoon', slots: [] as Slot[] },
    { title: 'Evening', slots: [] as Slot[] },
  ];
  for (const slot of slots) {
    const h = slot.start.getHours();
    groups[h < 12 ? 0 : h < 17 ? 1 : 2].slots.push(slot);
  }
  return groups.filter((g) => g.slots.length > 0);
}

/** Pick a staff member for a slot: the preferred one if free, otherwise the first free. */
export function assignStaff(slot: Slot, preferredStaffId?: string | null): string | null {
  if (!slot.available) return null;
  if (preferredStaffId && slot.staffIds.includes(preferredStaffId)) return preferredStaffId;
  return slot.staffIds[0] ?? null;
}

/** True when a confirmed booking can still be changed under the cancellation policy. */
export function canModifyBooking(startsAt: string, now: Date, cutoffHours: number): boolean {
  return new Date(startsAt).getTime() - now.getTime() >= cutoffHours * 60 * MINUTE_MS;
}

export function isUpcoming(b: Pick<Booking, 'startsAt' | 'status'>, now: Date): boolean {
  return b.status === 'confirmed' && new Date(b.startsAt).getTime() > now.getTime();
}
