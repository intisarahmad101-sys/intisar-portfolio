// Quote form rules. Plain ES module with no Node APIs so the browser can use the
// same rules for instant feedback (it is bundled into public/js/site.js).
// Every message says what is wrong and how to fix it.

import { parseDesign, encodeDesign } from './pricing.js';

export const LIMITS = { name: 80, email: 120, phone: 30, location: 80, dimensions: 120, message: 2000, messageMin: 20 };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

/**
 * @param {Record<string, unknown>} input raw form fields
 * @param {{ projectTypes: string[], budgets: string[], timelines: string[], catalog?: object }} options allowed select values,
 *   plus the configurator catalog to check a design sent from the 3D configurator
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
    dimensions: clean(raw.dimensions),
    design: clean(raw.design),
    message: typeof raw.message === 'string' ? raw.message.trim() : '',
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
      errors.phone = 'Enter a phone number with 7 to 15 digits, for example (828) 555-0147, or leave it blank.';
  }

  if (!values.projectType) errors.projectType = 'Choose the type of project, or pick "Something else".';
  else if (!options.projectTypes.includes(values.projectType)) errors.projectType = 'Choose one of the project types in the list.';

  if (!values.budget) errors.budget = 'Choose a budget range. "Not sure yet" is fine.';
  else if (!options.budgets.includes(values.budget)) errors.budget = 'Choose one of the budget ranges in the list.';

  if (values.timeline && !options.timelines.includes(values.timeline)) errors.timeline = 'Choose one of the timeline options in the list.';

  if (values.location.length > LIMITS.location) errors.location = `Shorten the location to ${LIMITS.location} characters, for example a town or ZIP code.`;

  if (values.dimensions.length > LIMITS.dimensions)
    errors.dimensions = `Shorten the sizes to ${LIMITS.dimensions} characters, for example "240 x 100 cm, seats 10".`;

  // The design comes from the configurator, not from typing, so a broken one is dropped rather than shown as an error.
  if (values.design) {
    const parsed = options.catalog ? parseDesign(values.design, options.catalog) : null;
    values.design = parsed ? encodeDesign(parsed) : '';
  }

  if (!values.message) errors.message = 'Describe the project in a sentence or two: the room, the piece and any sizes you know.';
  else if (values.message.length < LIMITS.messageMin)
    errors.message = `Add a little more detail (at least ${LIMITS.messageMin} characters), such as the room, the piece and rough sizes.`;
  else if (values.message.length > LIMITS.message)
    errors.message = `Shorten the description to ${LIMITS.message} characters. You can send drawings or photos after we reply.`;

  return { values, errors, ok: Object.keys(errors).length === 0 };
}

/** Order used for the error summary at the top of the form. */
export const FIELD_ORDER = ['name', 'email', 'phone', 'projectType', 'dimensions', 'budget', 'timeline', 'location', 'message'];
