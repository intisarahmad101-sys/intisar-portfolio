/**
 * AJAX cart: Cart API client, <cart-drawer> and <product-form>.
 * Uses /cart/add.js, /cart/change.js and /cart.js. The drawer re-renders from the cart JSON,
 * so no extra section requests are needed after each change.
 */
import { debounce, escapeHtml, formatMoney, interpolate, resizeImage, trapFocus } from './theme-utils.js';

const theme = () => globalThis.theme || {};
const routes = () => ({
  cartAdd: '/cart/add.js',
  cartChange: '/cart/change.js',
  cart: '/cart.js',
  ...(theme().routes || {}),
});
const strings = () => theme().strings || {};

class CartError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'CartError';
    this.status = status;
  }
}

async function parseResponse(response) {
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || (data && data.status && data.status >= 400)) {
    const message = (data && (data.description || data.message)) || strings().cartError || 'Cart request failed';
    throw new CartError(message, response.status);
  }
  return data;
}

export const CartAPI = {
  /** @param {FormData|{id:number, quantity?:number}} item */
  async add(item) {
    const isForm = typeof FormData !== 'undefined' && item instanceof FormData;
    const response = await fetch(routes().cartAdd, {
      method: 'POST',
      headers: isForm
        ? { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
        : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: isForm ? item : JSON.stringify({ items: [{ id: item.id, quantity: item.quantity ?? 1 }] }),
    });
    return parseResponse(response);
  },

  /** Sets the quantity of a line, identified by its line item key. 0 removes it. */
  async change(key, quantity) {
    const response = await fetch(routes().cartChange, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: key, quantity }),
    });
    return parseResponse(response);
  },

  async get() {
    const response = await fetch(routes().cart, { headers: { Accept: 'application/json' } });
    return parseResponse(response);
  },
};

/** Progress toward the free shipping threshold. Amounts in cents. */
export function freeShippingProgress(totalCents, thresholdCents) {
  if (!thresholdCents || thresholdCents <= 0) return { enabled: false, reached: true, remaining: 0, percent: 100 };
  const remaining = Math.max(thresholdCents - totalCents, 0);
  const percent = Math.min(Math.round((totalCents / thresholdCents) * 100), 100);
  return { enabled: true, reached: remaining === 0, remaining, percent };
}

const ICON_MINUS =
  '<svg class="icon icon--minus" aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 12h12"/></svg>';
const ICON_PLUS =
  '<svg class="icon icon--plus" aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>';

/** Markup for one cart line. Mirrors snippets/cart-item.liquid. */
export function renderCartItem(item, line, format) {
  const s = strings();
  const title = escapeHtml(item.product_title);
  const label = (template, fallback) => escapeHtml(interpolate(template || fallback, { product: item.product_title }));
  const image = item.image
    ? `<img src="${escapeHtml(resizeImage(item.image, 240))}" alt="" width="120" height="120" loading="lazy" class="cart-item__image">`
    : '';
  const variant =
    item.product_has_only_default_variant || !item.variant_title
      ? ''
      : `<p class="cart-item__variant">${escapeHtml(item.variant_title)}</p>`;
  const original =
    item.original_line_price > item.final_line_price
      ? `<s class="cart-item__original">${escapeHtml(formatMoney(item.original_line_price, format))}</s>`
      : '';

  return `<li class="cart-item" data-key="${escapeHtml(item.key)}" data-line="${line}">
  <a href="${escapeHtml(item.url)}" class="cart-item__media" tabindex="-1" aria-hidden="true">${image}</a>
  <div class="cart-item__details">
    <a href="${escapeHtml(item.url)}" class="cart-item__title">${title}</a>
    ${variant}
    <div class="cart-item__row">
      <div class="quantity quantity--small">
        <button type="button" class="quantity__button" data-cart-quantity="minus" aria-label="${label(s.decrease, 'Decrease quantity for [product]')}">${ICON_MINUS}</button>
        <input type="number" class="quantity__input" value="${Number(item.quantity)}" min="0" inputmode="numeric" aria-label="${label(s.quantityFor, 'Quantity for [product]')}" data-cart-quantity-input>
        <button type="button" class="quantity__button" data-cart-quantity="plus" aria-label="${label(s.increase, 'Increase quantity for [product]')}">${ICON_PLUS}</button>
      </div>
      <button type="button" class="cart-item__remove" data-cart-remove>${escapeHtml(s.remove || 'Remove')}</button>
    </div>
  </div>
  <div class="cart-item__price">${original}<span>${escapeHtml(formatMoney(item.final_line_price, format))}</span></div>
</li>`;
}

export class CartDrawer extends HTMLElement {
  connectedCallback() {
    this.panel = this.querySelector('[role="dialog"]');
    this.itemsList = this.querySelector('[data-cart-items]');
    this.releaseFocus = null;
    this.opener = null;

    this.addEventListener('click', (event) => this.onClick(event));
    this.addEventListener('change', (event) => this.onInputChange(event));
    this.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.isOpen) this.close();
    });
    this.queueChange = debounce((key, quantity) => this.changeLine(key, quantity), 350);
  }

  get isOpen() {
    return this.classList.contains('is-open');
  }

  open(opener) {
    if (this.isOpen) return;
    this.opener = opener || document.activeElement;
    this.removeAttribute('inert');
    this.classList.add('is-open');
    document.body.classList.add('is-locked');
    this.releaseFocus = trapFocus(this.panel);
    this.panel.focus();
    this.dispatchEvent(new CustomEvent('cart:open', { bubbles: true }));
  }

  close() {
    if (!this.isOpen) return;
    this.classList.remove('is-open');
    this.setAttribute('inert', '');
    document.body.classList.remove('is-locked');
    if (this.releaseFocus) this.releaseFocus();
    this.releaseFocus = null;
    if (this.opener && typeof this.opener.focus === 'function') this.opener.focus();
    this.dispatchEvent(new CustomEvent('cart:close', { bubbles: true }));
  }

  onClick(event) {
    const target = event.target;
    if (target.closest('[data-cart-close]')) {
      event.preventDefault();
      this.close();
      return;
    }
    const item = target.closest('.cart-item');
    if (!item) return;
    const input = item.querySelector('[data-cart-quantity-input]');
    const current = Number(input ? input.value : 0);

    if (target.closest('[data-cart-remove]')) {
      this.changeLine(item.dataset.key, 0);
      return;
    }
    const stepper = target.closest('[data-cart-quantity]');
    if (stepper && input) {
      const next = stepper.dataset.cartQuantity === 'plus' ? current + 1 : Math.max(current - 1, 0);
      input.value = String(next);
      this.queueChange(item.dataset.key, next);
    }
  }

  onInputChange(event) {
    const input = event.target.closest('[data-cart-quantity-input]');
    if (!input) return;
    const item = input.closest('.cart-item');
    const quantity = Math.max(parseInt(input.value, 10) || 0, 0);
    this.queueChange(item.dataset.key, quantity);
  }

  async changeLine(key, quantity) {
    const item = this.querySelector(`.cart-item[data-key="${CSS.escape(key)}"]`);
    if (item) item.classList.add('is-updating');
    this.showError('');
    try {
      const cart = await CartAPI.change(key, quantity);
      this.render(cart);
    } catch (error) {
      if (item) item.classList.remove('is-updating');
      this.showError(error.message);
      try {
        this.render(await CartAPI.get());
      } catch {
        /* keep the current markup */
      }
    }
  }

  showError(message) {
    const el = this.querySelector('[data-cart-error]');
    if (!el) return;
    el.textContent = message;
    el.hidden = !message;
  }

  /** Re-renders the drawer, header count and shipping bar from a /cart.js response. */
  render(cart) {
    const format = theme().moneyFormat;
    const hadFocusKey = document.activeElement && document.activeElement.closest('.cart-item')?.dataset.key;

    this.itemsList.innerHTML = cart.items.map((item, index) => renderCartItem(item, index + 1, format)).join('');
    const empty = cart.item_count === 0;
    this.querySelector('[data-cart-empty]').hidden = !empty;
    this.querySelector('[data-cart-footer]').hidden = empty;

    const subtotal = this.querySelector('[data-cart-subtotal]');
    if (subtotal) subtotal.textContent = formatMoney(cart.total_price, format);
    const count = this.querySelector('[data-cart-drawer-count]');
    if (count) count.textContent = `(${cart.item_count})`;

    this.updateUpsell(cart);
    updateFreeShippingBars(cart.total_price);
    updateCartCount(cart.item_count);

    if (hadFocusKey) {
      const row = this.querySelector(`.cart-item[data-key="${CSS.escape(hadFocusKey)}"] [data-cart-quantity-input]`);
      (row || this.panel).focus();
    }
    document.dispatchEvent(new CustomEvent('cart:updated', { detail: { cart } }));
  }

  updateUpsell(cart) {
    const upsell = this.querySelector('[data-upsell]');
    if (!upsell) return;
    const productId = Number(this.dataset.upsellProductId);
    const inCart = cart.items.some((item) => item.product_id === productId);
    upsell.hidden = inCart || cart.item_count === 0;
  }
}

export function updateFreeShippingBars(totalCents) {
  const s = strings();
  document.querySelectorAll('[data-free-shipping]').forEach((bar) => {
    const threshold = Number(bar.dataset.threshold || theme().freeShippingThreshold || 0);
    const progress = freeShippingProgress(totalCents, threshold);
    const message = bar.querySelector('[data-free-shipping-message]');
    const fill = bar.querySelector('[data-free-shipping-fill]');
    const track = bar.querySelector('[data-free-shipping-track]');
    if (message) {
      message.textContent = progress.reached
        ? s.freeShippingReached || 'Free shipping unlocked'
        : interpolate(s.freeShippingRemaining || 'You are [amount] away from free shipping', {
            amount: formatMoney(progress.remaining),
          });
    }
    if (fill) fill.style.width = `${progress.percent}%`;
    if (track) track.setAttribute('aria-valuenow', String(progress.percent));
    bar.classList.toggle('is-reached', progress.reached);
  });
}

export function updateCartCount(count) {
  document.querySelectorAll('[data-cart-count]').forEach((bubble) => {
    const visible = bubble.querySelector('[aria-hidden="true"]');
    const label = bubble.querySelector('.visually-hidden');
    if (visible) visible.textContent = String(count);
    if (label) label.textContent = label.textContent.replace(/\d+/, String(count));
    bubble.classList.toggle('cart-count--empty', count === 0);
    bubble.classList.remove('is-bumped');
    void bubble.offsetWidth;
    bubble.classList.add('is-bumped');
  });
  const status = document.getElementById('CartStatus');
  if (status) status.textContent = `${strings().cartCount || 'Cart items'}: ${count}`;
}

export class ProductForm extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    if (!this.form) return;
    this.submitButton = this.form.querySelector('[type="submit"]');
    this.errorEl = this.querySelector('[data-form-error]');
    this.form.addEventListener('submit', (event) => this.onSubmit(event));
  }

  async onSubmit(event) {
    const drawer = document.querySelector('cart-drawer');
    if (theme().cartType === 'page' || !drawer) return; // let the browser post to /cart/add
    event.preventDefault();
    if (this.submitButton.getAttribute('aria-disabled') === 'true') return;

    this.setError('');
    this.submitButton.setAttribute('aria-disabled', 'true');
    this.submitButton.classList.add('is-loading');
    try {
      await CartAPI.add(new FormData(this.form));
      const cart = await CartAPI.get();
      drawer.render(cart);
      drawer.open(this.submitButton);
      this.dispatchEvent(new CustomEvent('product:added', { bubbles: true, detail: { cart } }));
    } catch (error) {
      this.setError(error.message);
    } finally {
      this.submitButton.removeAttribute('aria-disabled');
      this.submitButton.classList.remove('is-loading');
    }
  }

  setError(message) {
    if (!this.errorEl) return;
    this.errorEl.textContent = message;
    this.errorEl.hidden = !message;
  }
}

function onCartToggle(event) {
  const toggle = event.target.closest('[data-cart-drawer-toggle]');
  if (!toggle) return;
  const drawer = document.querySelector('cart-drawer');
  if (!drawer) return;
  event.preventDefault();
  drawer.open(toggle);
}

if (!customElements.get('cart-drawer')) customElements.define('cart-drawer', CartDrawer);
if (!customElements.get('product-form')) customElements.define('product-form', ProductForm);
document.addEventListener('click', onCartToggle);
