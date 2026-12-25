import { Booking } from '../src/api/types';
import { bookingsReducer, displayStatus, splitBookings } from '../src/state/bookingsReducer';

const NOW = new Date(2027, 2, 2, 12, 0);
const mk = (id: string, dayOffset: number, status: Booking['status'] = 'confirmed'): Booking => ({
  id,
  serviceId: 'sv-cut',
  staffId: 'st-amara',
  startsAt: new Date(2027, 2, 2 + dayOffset, 10).toISOString(),
  durationMin: 45,
  priceCents: 4500,
  status,
  createdAt: NOW.toISOString(),
});

describe('bookingsReducer', () => {
  it('loads, inserts, updates and clears', () => {
    let s = bookingsReducer([], { type: 'loaded', bookings: [mk('a', 1)] });
    s = bookingsReducer(s, { type: 'upserted', booking: mk('b', 2) });
    expect(s.map((b) => b.id)).toEqual(['a', 'b']);
    s = bookingsReducer(s, { type: 'upserted', booking: mk('a', 1, 'cancelled') });
    expect(s.find((b) => b.id === 'a')!.status).toBe('cancelled');
    expect(s).toHaveLength(2);
    expect(bookingsReducer(s, { type: 'cleared' })).toEqual([]);
  });
});

describe('splitBookings', () => {
  it('sorts upcoming soonest first and past newest first', () => {
    const { upcoming, past } = splitBookings(
      [mk('far', 5), mk('soon', 1), mk('old', -5), mk('recent', -1), mk('cx', 3, 'cancelled')],
      NOW,
    );
    expect(upcoming.map((b) => b.id)).toEqual(['soon', 'far']);
    expect(past.map((b) => b.id)).toEqual(['cx', 'recent', 'old']);
  });
});

describe('displayStatus', () => {
  it('shows past confirmed bookings as completed', () => {
    expect(displayStatus(mk('x', -1), NOW)).toBe('completed');
    expect(displayStatus(mk('x', 1), NOW)).toBe('confirmed');
    expect(displayStatus(mk('x', -1, 'cancelled'), NOW)).toBe('cancelled');
  });
});
