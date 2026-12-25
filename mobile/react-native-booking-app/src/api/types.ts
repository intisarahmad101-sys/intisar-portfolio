export type ServiceCategory = 'hair' | 'skin' | 'nails' | 'massage';

export interface Service {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  durationMin: number;
  /** Price in the smallest currency unit (cents). */
  priceCents: number;
  /** Staff ids who can perform this service. */
  staffIds: string[];
  popular?: boolean;
}

/** Weekly working hours, minutes from midnight. Index 0 = Sunday. `null` = day off. */
export type WeeklyHours = ({ start: number; end: number } | null)[];

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  rating: number;
  hours: WeeklyHours;
  /** Background colour for the initials avatar (no photos in the demo). */
  avatarColor: string;
}

export type BookingStatus = 'confirmed' | 'cancelled' | 'completed';

export interface Booking {
  id: string;
  serviceId: string;
  staffId: string;
  /** ISO string of the appointment start, local time of the business. */
  startsAt: string;
  durationMin: number;
  priceCents: number;
  status: BookingStatus;
  notes?: string;
  createdAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
}

export interface NewBooking {
  serviceId: string;
  staffId: string;
  startsAt: string;
  notes?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: 'conflict' | 'not_found' | 'invalid' | 'unauthorized' | 'network',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
