import { StaffMember } from '../src/api/types';
import {
  assignStaff,
  bookableDays,
  canModifyBooking,
  generateSlots,
  groupSlots,
  isStaffFree,
  isUpcoming,
  overlaps,
  SlotBooking,
  workingWindow,
} from '../src/lib/slots';

// Tuesday 2 March 2027, 08:00 local time.
const NOW = new Date(2027, 2, 2, 8, 0);
const TUESDAY = new Date(2027, 2, 2);
const MONDAY = new Date(2027, 2, 1);

const h = (s: number, e: number) => ({ start: s * 60, end: e * 60 });
const ana: StaffMember = {
  id: 'ana',
  name: 'Ana Test',
  role: 'Stylist',
  rating: 5,
  avatarColor: '#000',
  hours: [null, null, h(9, 12), h(9, 12), null, null, null],
};
const ben: StaffMember = {
  ...ana,
  id: 'ben',
  name: 'Ben Test',
  hours: [null, null, h(10, 13), null, null, null, null],
};

const booking = (
  staffId: string,
  hour: number,
  minute: number,
  durationMin: number,
  extra: Partial<SlotBooking> = {},
): SlotBooking => ({
  id: `${staffId}-${hour}-${minute}`,
  staffId,
  startsAt: new Date(2027, 2, 2, hour, minute).toISOString(),
  durationMin,
  status: 'confirmed',
  ...extra,
});

const labels = (slots: { label: string; available: boolean }[], onlyAvailable = true) =>
  slots.filter((s) => !onlyAvailable || s.available).map((s) => s.label);

describe('overlaps', () => {
  it('treats touching intervals as free', () => {
    expect(overlaps(0, 10, 10, 20)).toBe(false);
    expect(overlaps(10, 20, 0, 10)).toBe(false);
  });
  it('detects partial and full overlap', () => {
    expect(overlaps(0, 10, 5, 15)).toBe(true);
    expect(overlaps(0, 30, 10, 20)).toBe(true);
    expect(overlaps(10, 20, 0, 30)).toBe(true);
  });
});

describe('workingWindow', () => {
  it('returns the shift for a working day', () => {
    const w = workingWindow(ana, TUESDAY)!;
    expect(w.start.getHours()).toBe(9);
    expect(w.end.getHours()).toBe(12);
  });
  it('returns null on a day off or an invalid shift', () => {
    expect(workingWindow(ana, MONDAY)).toBeNull();
    const broken = { ...ana, hours: [null, null, { start: 600, end: 600 }, null, null, null, null] };
    expect(workingWindow(broken, TUESDAY)).toBeNull();
  });
});

describe('generateSlots', () => {
  const base = { date: TUESDAY, now: NOW, bookings: [] as SlotBooking[], stepMin: 30, leadTimeMin: 0 };

  it('lists every start time where the whole service fits in the shift', () => {
    const slots = generateSlots({ ...base, staff: [ana], durationMin: 60 });
    expect(labels(slots)).toEqual(['9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM']);
  });

  it('returns nothing on a day off, or for invalid input', () => {
    expect(generateSlots({ ...base, date: MONDAY, staff: [ana], durationMin: 30 })).toEqual([]);
    expect(generateSlots({ ...base, staff: [ana], durationMin: 0 })).toEqual([]);
    expect(generateSlots({ ...base, staff: [ana], durationMin: 30, stepMin: 0 })).toEqual([]);
  });

  it('blocks times that overlap an existing booking and marks them as booked', () => {
    const slots = generateSlots({ ...base, staff: [ana], durationMin: 60, bookings: [booking('ana', 10, 0, 30)] });
    expect(labels(slots)).toEqual(['9:00 AM', '10:30 AM', '11:00 AM']);
    const blocked = slots.find((s) => s.label === '9:30 AM')!;
    expect(blocked.available).toBe(false);
    expect(blocked.reason).toBe('booked');
    expect(blocked.staffIds).toEqual([]);
  });

  it('keeps the clean-up buffer free after each booking and before the next', () => {
    const slots = generateSlots({
      ...base,
      staff: [ana],
      durationMin: 30,
      bufferMin: 15,
      bookings: [booking('ana', 10, 0, 30)],
    });
    // 9:30 + 30 min + 15 min buffer runs into 10:00; 10:30 is inside the previous buffer.
    expect(labels(slots)).toEqual(['9:00 AM', '11:00 AM', '11:30 AM']);
  });

  it('ignores cancelled bookings and bookings of other staff', () => {
    const slots = generateSlots({
      ...base,
      staff: [ana],
      durationMin: 60,
      bookings: [booking('ana', 9, 0, 180, { status: 'cancelled' }), booking('ben', 9, 0, 180)],
    });
    expect(labels(slots)).toHaveLength(5);
  });

  it('marks times inside the lead time as past', () => {
    const now = new Date(2027, 2, 2, 9, 40);
    const slots = generateSlots({ ...base, now, leadTimeMin: 60, staff: [ana], durationMin: 30 });
    expect(slots.filter((s) => s.reason === 'past').map((s) => s.label)).toEqual([
      '9:00 AM',
      '9:30 AM',
      '10:00 AM',
      '10:30 AM',
    ]);
    expect(labels(slots)).toEqual(['11:00 AM', '11:30 AM']);
  });

  it('uses a 60 minute lead time and 15 minute steps by default', () => {
    const now = new Date(2027, 2, 2, 10, 0);
    const slots = generateSlots({ date: TUESDAY, now, bookings: [], staff: [ana], durationMin: 30 });
    expect(labels(slots)[0]).toBe('11:00 AM');
    expect(labels(slots)).toEqual(['11:00 AM', '11:15 AM', '11:30 AM']);
  });

  it('lets a rescheduled booking reuse its own time', () => {
    const own = booking('ana', 9, 0, 60);
    const without = generateSlots({ ...base, staff: [ana], durationMin: 60, bookings: [own] });
    const withIgnore = generateSlots({
      ...base,
      staff: [ana],
      durationMin: 60,
      bookings: [own],
      ignoreBookingId: own.id,
    });
    expect(labels(without)).not.toContain('9:00 AM');
    expect(labels(withIgnore)).toContain('9:00 AM');
  });

  it('merges several staff: a slot is free when anyone is free, sorted by time', () => {
    const slots = generateSlots({
      ...base,
      staff: [ana, ben],
      durationMin: 60,
      bookings: [booking('ana', 10, 0, 60)],
    });
    const ten = slots.find((s) => s.label === '10:00 AM')!;
    expect(ten.available).toBe(true);
    expect(ten.staffIds).toEqual(['ben']);
    const nine = slots.find((s) => s.label === '9:30 AM')!;
    expect(nine.available).toBe(false);
    expect(slots[slots.length - 1].label).toBe('12:00 PM');
    const times = slots.map((s) => s.start.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});

describe('isStaffFree', () => {
  it('honours the buffer on both sides', () => {
    const bookings = [booking('ana', 10, 0, 30)];
    expect(isStaffFree('ana', new Date(2027, 2, 2, 10, 30), 30, bookings, 0)).toBe(true);
    expect(isStaffFree('ana', new Date(2027, 2, 2, 10, 30), 30, bookings, 10)).toBe(false);
    expect(isStaffFree('ana', new Date(2027, 2, 2, 9, 30), 20, bookings, 10)).toBe(true);
    expect(isStaffFree('ana', new Date(2027, 2, 2, 9, 30), 30, bookings, 10)).toBe(false);
  });
});

describe('bookableDays', () => {
  it('skips days nobody works and stops at the count', () => {
    const days = bookableDays([ana], MONDAY, 3);
    expect(days.map((d) => d.getDate())).toEqual([2, 3, 9]);
  });
  it('returns an empty list when nobody works inside the horizon', () => {
    const off = { ...ana, hours: [null, null, null, null, null, null, null] };
    expect(bookableDays([off], MONDAY, 5)).toEqual([]);
  });
});

describe('groupSlots', () => {
  it('groups by part of day and drops empty groups', () => {
    const late: StaffMember = { ...ana, hours: [null, null, h(11, 19), null, null, null, null] };
    const slots = generateSlots({
      date: TUESDAY,
      now: NOW,
      bookings: [],
      staff: [late],
      durationMin: 60,
      stepMin: 60,
      leadTimeMin: 0,
    });
    const groups = groupSlots(slots);
    expect(groups.map((g) => g.title)).toEqual(['Morning', 'Afternoon', 'Evening']);
    expect(groups[0].slots.map((s) => s.label)).toEqual(['11:00 AM']);
    expect(groups[2].slots.map((s) => s.label)).toEqual(['5:00 PM', '6:00 PM']);
    expect(groupSlots(slots.slice(0, 1)).map((g) => g.title)).toEqual(['Morning']);
  });
});

describe('assignStaff', () => {
  const slot = { start: NOW, label: '', staffIds: ['ana', 'ben'], available: true };
  it('prefers the chosen person when free', () => {
    expect(assignStaff(slot, 'ben')).toBe('ben');
  });
  it('falls back to the first free person', () => {
    expect(assignStaff(slot, null)).toBe('ana');
    expect(assignStaff(slot, 'zoe')).toBe('ana');
  });
  it('returns null for unavailable slots', () => {
    expect(assignStaff({ ...slot, available: false, staffIds: [] }, 'ana')).toBeNull();
  });
});

describe('policy helpers', () => {
  it('allows changes only before the cut-off', () => {
    const in13h = new Date(NOW.getTime() + 13 * 3_600_000).toISOString();
    const in11h = new Date(NOW.getTime() + 11 * 3_600_000).toISOString();
    expect(canModifyBooking(in13h, NOW, 12)).toBe(true);
    expect(canModifyBooking(in11h, NOW, 12)).toBe(false);
  });
  it('treats only future confirmed bookings as upcoming', () => {
    const future = new Date(NOW.getTime() + 3_600_000).toISOString();
    const past = new Date(NOW.getTime() - 3_600_000).toISOString();
    expect(isUpcoming({ startsAt: future, status: 'confirmed' }, NOW)).toBe(true);
    expect(isUpcoming({ startsAt: future, status: 'cancelled' }, NOW)).toBe(false);
    expect(isUpcoming({ startsAt: past, status: 'confirmed' }, NOW)).toBe(false);
  });
});
