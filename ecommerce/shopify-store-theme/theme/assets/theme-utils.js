/**
 * Shared helpers for the Velloro theme. Plain ES module, no dependencies.
 */

const FORMAT_PATTERN = /\{\{\s*(\w+)\s*\}\}/;

function groupDigits(cents, precision, thousands, decimal) {
  if (Number.isNaN(cents) || cents == null) return '0';
  const fixed = (cents / 100).toFixed(precision);
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/(\d)(?=(\d{3})+(?!\d))/g, `$1${thousands}`);
  return fraction ? `${grouped}${decimal}${fraction}` : grouped;
}

/**
 * Formats an amount in cents with a Shopify money format such as "${{amount}}".
 * @param {number|string} cents
 * @param {string} [format]
 */
export function formatMoney(cents, format) {
  const value = typeof cents === 'string' ? Number(cents.replace('.', '')) : Number(cents);
  const moneyFormat = format || (globalThis.theme && globalThis.theme.moneyFormat) || '${{amount}}';
  const match = moneyFormat.match(FORMAT_PATTERN);
  if (!match) return moneyFormat;

  let amount;
  switch (match[1]) {
    case 'amount_no_decimals':
      amount = groupDigits(value, 0, ',', '.');
      break;
    case 'amount_with_comma_separator':
      amount = groupDigits(value, 2, '.', ',');
      break;
    case 'amount_no_decimals_with_comma_separator':
      amount = groupDigits(value, 0, '.', ',');
      break;
    case 'amount_with_apostrophe_separator':
      amount = groupDigits(value, 2, "'", '.');
      break;
    case 'amount_with_space_separator':
      amount = groupDigits(value, 2, ' ', ',');
      break;
    default:
      amount = groupDigits(value, 2, ',', '.');
  }
  return moneyFormat.replace(FORMAT_PATTERN, amount);
}

/** Escapes text for safe use inside HTML markup. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function debounce(fn, wait = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/** Requests a resized version of a Shopify CDN image URL. */
export function resizeImage(url, width) {
  if (!url) return '';
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}width=${width}`;
}

/** Replaces [placeholder] tokens in a translated string. */
export function interpolate(template, values) {
  return String(template ?? '').replace(/\[(\w+)\]/g, (_, key) => (key in values ? values[key] : ''));
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function getFocusable(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE)).filter(
    (el) => !el.closest('[hidden]') && el.getAttribute('aria-hidden') !== 'true'
  );
}

/**
 * Keeps keyboard focus inside a container (dialogs, drawers). Returns a cleanup function.
 */
export function trapFocus(container) {
  const onKeydown = (event) => {
    if (event.key !== 'Tab') return;
    const focusable = getFocusable(container);
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !container.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !container.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', onKeydown);
  return () => document.removeEventListener('keydown', onKeydown);
}

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
