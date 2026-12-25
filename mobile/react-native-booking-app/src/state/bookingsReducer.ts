import { Booking } from '../api/types';
import { isUpcoming } from '../lib/slots';

export type BookingsAction =
  { type: 'loaded'; bookings: Booking[] } | { type: 'upserted'; booking: Booking } | { type: 'cleared' };

export function bookingsReducer(state: Booking[], action: BookingsAction): Booking[] {
  switch (action.type) {
    case 'loaded':
      return [...action.bookings];
    case 'upserted': {
      const exists = state.some((b) => b.id === action.booking.id);
      return exists ? state.map((b) => (b.id === action.booking.id ? action.booking : b)) : [...state, action.booking];
    }
    case 'cleared':
      return [];
  }
}

/** Upcoming soonest-first; past and cancelled most-recent-first. */
export function splitBookings(bookings: Booking[], now: Date): { upcoming: Booking[]; past: Booking[] } {
  const upcoming: Booking[] = [];
  const past: Booking[] = [];
  for (const b of bookings) (isUpcoming(b, now) ? upcoming : past).push(b);
  const t = (b: Booking) => new Date(b.startsAt).getTime();
  upcoming.sort((a, b) => t(a) - t(b));
  past.sort((a, b) => t(b) - t(a));
  return { upcoming, past };
}

/** Status shown to the customer: confirmed bookings in the past read as completed. */
export function displayStatus(b: Booking, now: Date): Booking['status'] {
  if (b.status === 'confirmed' && new Date(b.startsAt).getTime() <= now.getTime()) return 'completed';
  return b.status;
}
