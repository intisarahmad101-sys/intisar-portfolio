import { Booking, NewBooking, Service, StaffMember, User } from './types';

export interface Session {
  user: User;
  token: string;
}

/**
 * Everything the app needs from a backend. The mock implementation runs on the
 * device; `createRestApi` talks to a real server with the same contract.
 */
export interface BookingApi {
  signIn(email: string, password: string): Promise<Session>;
  /** Re-attach a session saved on the device after an app restart. */
  restoreSession(session: Session): void;
  signOut(): void;
  listServices(): Promise<Service[]>;
  listStaff(): Promise<StaffMember[]>;
  /** Bookings for the signed-in customer. */
  listMyBookings(): Promise<Booking[]>;
  /** Busy times for staff (other customers' bookings), without personal details. */
  listBusy(
    fromISO: string,
    toISO: string,
  ): Promise<Pick<Booking, 'id' | 'staffId' | 'startsAt' | 'durationMin' | 'status'>[]>;
  createBooking(input: NewBooking): Promise<Booking>;
  cancelBooking(id: string): Promise<Booking>;
  rescheduleBooking(id: string, change: { staffId: string; startsAt: string }): Promise<Booking>;
}
