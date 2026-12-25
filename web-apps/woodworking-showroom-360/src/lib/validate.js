// Quote form rules. Plain ES module with no Node APIs so the browser can use the
// same rules for instant feedback (public/js/validate.js is a copy made at build time).
// Every message says what is wrong and how to fix it.

export const LIMITS = { name: 80, email: 120, phone: 30, location: 80, message: 2000, messageMin: 20 };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

/**
 * @param {Record<string, unknown>} input raw form fields
 * @param {{ projectTypes: string[], rooms?: string[], budgets: string[], timelines: string[] }} options allowed values
 * @returns {{ values: Record<string,string>, errors: Record<string,string>, ok: boolean }}
 */
export function validateQuote(input, options) {
  const raw = input || {};
  const values = {
    name: clean(raw.name),
    email: clean(raw.email).toLowerCase(),
    phone: clean(raw.phone),
    projectType: clean(raw.projectType),
    budget: clean(raw.budget),
    timeline: clean(raw.timeline),
    location: clean(raw.location),
    message: typeof raw.message === 'string' ? raw.message.trim() : '',
    // Checkboxes: one value arrives as a string, several as an array.
    rooms: (Array.isArray(raw.rooms) ? raw.rooms : raw.rooms ? [raw.rooms] : []).map(clean).filter(Boolean),
  };
  const errors = {};

  if (!values.name) errors.name = 'Enter your name so we know who to reply to.';
  else if (values.name.length > LIMITS.name) errors.name = `Shorten your name to ${LIMITS.name} characters or fewer.`;

  if (!values.email) errors.email = 'Enter your email address, for example name@example.com.';
  else if (!EMAIL.test(values.email) || values.email.length > LIMITS.email)
    errors.email = 'Check the email address. It should look like name@example.com, with no spaces.';

  if (values.phone) {
    const digits = values.phone.replace(/\D/g, '');
    if (!/^[\d\s()+.-]+$/.test(values.phone) || digits.length < 7 || digits.length > 15)
      errors.phone = 'Enter a phone number with 7 to 15 digits, for example (802) 555-0147, or leave it blank.';
  }

  if (!values.projectType) errors.projectType = 'Choose the type of project, or pick "Something else".';
  else if (!options.projectTypes.includes(values.projectType)) errors.projectType = 'Choose one of the project types in the list.';

  const allowedRooms = options.rooms || [];
  if (values.rooms.length > allowedRooms.length || values.rooms.some((r) => !allowedRooms.includes(r))) {
    errors.rooms = 'Tick the rooms from the list, or leave them all unticked.';
    values.rooms = values.rooms.filter((r) => allowedRooms.includes(r));
  }
  values.rooms = [...new Set(values.rooms)];

  if (!values.budget) errors.budget = 'Choose a budget range. "Not sure yet" is fine.';
  else if (!options.budgets.includes(values.budget)) errors.budget = 'Choose one of the budget ranges in the list.';

  if (values.timeline && !options.timelines.includes(values.timeline)) errors.timeline = 'Choose one of the timeline options in the list.';

  if (values.location.length > LIMITS.location) errors.location = `Shorten the location to ${LIMITS.location} characters, for example a town or ZIP code.`;

  if (!values.message) errors.message = 'Describe the project in a sentence or two: the room, the piece and any sizes you know.';
  else if (values.message.length < LIMITS.messageMin)
    errors.message = `Add a little more detail (at least ${LIMITS.messageMin} characters), such as the room, the piece and rough sizes.`;
  else if (values.message.length > LIMITS.message)
    errors.message = `Shorten the description to ${LIMITS.message} characters. You can send drawings or photos after we reply.`;

  return { values, errors, ok: Object.keys(errors).length === 0 };
}

/** Order used for the error summary at the top of the form. */
export const FIELD_ORDER = ['name', 'email', 'phone', 'projectType', 'rooms', 'budget', 'timeline', 'location', 'message', 'photos'];
