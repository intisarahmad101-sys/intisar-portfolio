import { Service, StaffMember, WeeklyHours } from '../api/types';

/** Demo data for Nuvela Salon & Spa, a fictional business. */
export const BUSINESS = {
  name: 'Nuvela Salon & Spa',
  tagline: 'Hair, skin and wellness by appointment',
  address: '14 Orchard Row, Suite 2',
  phone: '(555) 014-2270',
  email: 'hello@nuvela.example',
  /** Same opening hours shown in the assistant answers. */
  hoursText: 'Tue to Fri 9:00 to 19:00, Sat 9:00 to 17:00, Sun 10:00 to 16:00, closed Mondays',
  cancellationHours: 12,
  slotStepMin: 15,
  bufferMin: 10,
} as const;

const h = (startHour: number, endHour: number) => ({ start: startHour * 60, end: endHour * 60 });

// Sun, Mon, Tue, Wed, Thu, Fri, Sat
const fullWeek: WeeklyHours = [h(10, 16), null, h(9, 19), h(9, 19), h(9, 19), h(9, 19), h(9, 17)];
const earlyWeek: WeeklyHours = [null, null, h(9, 15), h(9, 15), h(9, 15), h(11, 19), h(9, 17)];
const lateWeek: WeeklyHours = [h(10, 16), null, h(12, 19), null, h(12, 19), h(12, 19), h(9, 17)];

export const STAFF: StaffMember[] = [
  { id: 'st-amara', name: 'Amara Hale', role: 'Senior stylist', rating: 4.9, hours: fullWeek, avatarColor: '#2F6B5F' },
  {
    id: 'st-jonas',
    name: 'Jonas Reyes',
    role: 'Colour specialist',
    rating: 4.8,
    hours: lateWeek,
    avatarColor: '#C07A4F',
  },
  {
    id: 'st-priya',
    name: 'Priya Nandan',
    role: 'Skin therapist',
    rating: 4.9,
    hours: earlyWeek,
    avatarColor: '#5B5FA8',
  },
  {
    id: 'st-lena',
    name: 'Lena Brooks',
    role: 'Massage therapist',
    rating: 4.7,
    hours: fullWeek,
    avatarColor: '#9A5D7A',
  },
];

export const SERVICES: Service[] = [
  {
    id: 'sv-cut',
    name: 'Signature haircut',
    category: 'hair',
    description: 'Consultation, wash, precision cut and blow-dry finish. Suits every hair length.',
    durationMin: 45,
    priceCents: 4500,
    staffIds: ['st-amara', 'st-jonas'],
    popular: true,
  },
  {
    id: 'sv-colour',
    name: 'Full colour',
    category: 'hair',
    description: 'Root-to-tip colour with a gloss treatment. Includes a strand test at the start.',
    durationMin: 120,
    priceCents: 12000,
    staffIds: ['st-jonas'],
  },
  {
    id: 'sv-blowout',
    name: 'Blow-dry & style',
    category: 'hair',
    description: 'Wash and a smooth or voluminous blow-dry for an event or a fresh week.',
    durationMin: 30,
    priceCents: 3000,
    staffIds: ['st-amara', 'st-jonas'],
  },
  {
    id: 'sv-facial',
    name: 'Hydrating facial',
    category: 'skin',
    description: 'Cleanse, gentle exfoliation, mask and moisture boost for tired or dry skin.',
    durationMin: 60,
    priceCents: 7500,
    staffIds: ['st-priya'],
    popular: true,
  },
  {
    id: 'sv-brows',
    name: 'Brow shape & tint',
    category: 'skin',
    description: 'Mapping, wax shaping and a tint matched to your hair colour.',
    durationMin: 30,
    priceCents: 2800,
    staffIds: ['st-priya'],
  },
  {
    id: 'sv-mani',
    name: 'Gel manicure',
    category: 'nails',
    description: 'Shape, cuticle care and long-wear gel colour that lasts up to two weeks.',
    durationMin: 45,
    priceCents: 3800,
    staffIds: ['st-priya', 'st-amara'],
  },
  {
    id: 'sv-massage',
    name: 'Deep tissue massage',
    category: 'massage',
    description: 'Focused pressure on tight shoulders, back and neck. Choose your pressure level.',
    durationMin: 60,
    priceCents: 8500,
    staffIds: ['st-lena'],
    popular: true,
  },
  {
    id: 'sv-relax',
    name: 'Relaxation massage',
    category: 'massage',
    description: 'Slow, full-body massage with warm oil to switch off and reset.',
    durationMin: 90,
    priceCents: 11000,
    staffIds: ['st-lena'],
  },
];

export const CATEGORY_LABELS: Record<Service['category'], string> = {
  hair: 'Hair',
  skin: 'Skin & brows',
  nails: 'Nails',
  massage: 'Massage',
};

export const CATEGORY_NOTES: Record<Service['category'], string[]> = {
  hair: [
    'Arrive with dry, unstyled hair if you can',
    'Bring a reference photo for big changes',
    'Aftercare advice included',
  ],
  skin: ['Skip retinol products for 48 hours before', 'Patch test available on request', 'Suitable for sensitive skin'],
  nails: ['Gel removal included if done by us', 'Over 60 colours to choose from', 'Lasts up to two weeks'],
  massage: [
    'Tell us about injuries when booking',
    'Arrive 10 minutes early to settle in',
    'Choose light, medium or firm pressure',
  ],
};
