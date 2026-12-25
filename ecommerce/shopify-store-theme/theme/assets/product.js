/**
 * Product page: <variant-picker> and <media-gallery>.
 */
import { formatMoney } from './theme-utils.js';

const strings = () => (globalThis.theme && globalThis.theme.strings) || {};

/** Returns the variant whose options match the selected values exactly, or undefined. */
export function findVariant(variants, selectedOptions) {
  return variants.find((variant) => variant.options.every((value, index) => value === selectedOptions[index]));
}

/**
 * Values of option `optionIndex` that have at least one available variant, given the values
 * selected in the options before it (top-down, like Shopify's own themes).
 */
export function getAvailableValues(variants, selectedOptions, optionIndex) {
  const values = new Set();
  variants.forEach((variant) => {
    if (!variant.available) return;
    const matchesEarlier = selectedOptions.slice(0, optionIndex).every((value, i) => variant.options[i] === value);
    if (matchesEarlier) values.add(variant.options[optionIndex]);
  });
  return values;
}

export class VariantPicker extends HTMLElement {
  connectedCallback() {
    const data = this.querySelector('script[data-variants]');
    this.variants = data ? JSON.parse(data.textContent) : [];
    this.fieldsets = Array.from(this.querySelectorAll('fieldset'));
    this.addEventListener('change', () => this.onChange());
    this.updateAvailability(this.getSelectedOptions());
  }

  getSelectedOptions() {
    return this.fieldsets.map((fieldset) => {
      const checked = fieldset.querySelector('input:checked');
      const select = fieldset.querySelector('select');
      return checked ? checked.value : select ? select.value : null;
    });
  }

  onChange() {
    const options = this.getSelectedOptions();
    this.fieldsets.forEach((fieldset, index) => {
      const label = fieldset.querySelector('[data-selected-value]');
      if (label) label.textContent = options[index];
    });
    this.updateAvailability(options);

    const variant = findVariant(this.variants, options);
    this.currentVariant = variant;
    this.updateButton(variant);
    if (variant) {
      this.updateFormInput(variant);
      this.updatePrice(variant);
      this.updateUrl(variant);
      this.updateMedia(variant);
    }
    this.dispatchEvent(new CustomEvent('variant:change', { bubbles: true, detail: { variant } }));
  }

  updateAvailability(options) {
    this.fieldsets.forEach((fieldset, index) => {
      const available = getAvailableValues(this.variants, options, index);
      fieldset.querySelectorAll('input[type="radio"]').forEach((input) => {
        const isAvailable = available.has(input.value);
        input.classList.toggle('is-unavailable', !isAvailable);
        const hint = input.nextElementSibling && input.nextElementSibling.querySelector('[data-unavailable-label]');
        if (hint) hint.hidden = isAvailable;
      });
    });
  }

  get form() {
    return document.getElementById(this.dataset.form);
  }

  updateFormInput(variant) {
    const input = this.form && this.form.querySelector('[name="id"]');
    if (input) {
      input.value = variant.id;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  updateButton(variant) {
    const button = this.form && this.form.querySelector('[data-add-button]');
    if (!button) return;
    const label = button.querySelector('[data-add-label]') || button;
    const s = strings();
    if (!variant) {
      button.disabled = true;
      label.textContent = s.unavailable || 'Unavailable';
    } else if (!variant.available) {
      button.disabled = true;
      label.textContent = s.soldOut || 'Sold out';
    } else {
      button.disabled = false;
      label.textContent = s.addToCart || 'Add to cart';
    }
  }

  updatePrice(variant) {
    const container = document.getElementById(`Price-${this.dataset.section}`);
    if (!container) return;
    const price = container.querySelector('[data-price]');
    const current = container.querySelector('[data-price-current]');
    const compare = container.querySelector('[data-price-compare]');
    const onSale = variant.compare_at_price != null && variant.compare_at_price > variant.price;
    if (current) current.textContent = formatMoney(variant.price);
    if (compare) {
      compare.textContent = onSale ? formatMoney(variant.compare_at_price) : '';
      compare.closest('.price__compare').hidden = !onSale;
    }
    if (price) {
      price.classList.toggle('price--on-sale', onSale);
      price.classList.toggle('price--sold-out', !variant.available);
    }
  }

  updateUrl(variant) {
    if (!this.dataset.url || typeof window.history.replaceState !== 'function') return;
    window.history.replaceState({}, '', `${this.dataset.url}?variant=${variant.id}`);
  }

  updateMedia(variant) {
    if (!variant.featured_media_id) return;
    const gallery = this.closest('.product')?.querySelector('media-gallery');
    if (gallery && typeof gallery.setActiveMedia === 'function') gallery.setActiveMedia(String(variant.featured_media_id));
  }
}

export class MediaGallery extends HTMLElement {
  connectedCallback() {
    this.slides = Array.from(this.querySelectorAll('[data-media-id]'));
    this.thumbs = Array.from(this.querySelectorAll('[data-media-target]'));
    this.thumbs.forEach((thumb, index) => {
      thumb.addEventListener('click', () => this.setActiveMedia(thumb.dataset.mediaTarget));
      thumb.addEventListener('keydown', (event) => this.onThumbKeydown(event, index));
    });
  }

  onThumbKeydown(event, index) {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = this.thumbs[(index + keys[event.key] + this.thumbs.length) % this.thumbs.length];
    next.focus();
    this.setActiveMedia(next.dataset.mediaTarget);
  }

  setActiveMedia(mediaId) {
    if (!this.slides.some((slide) => slide.dataset.mediaId === mediaId)) return;
    this.slides.forEach((slide) => {
      const active = slide.dataset.mediaId === mediaId;
      slide.hidden = !active;
      slide.classList.toggle('is-active', active);
    });
    this.thumbs.forEach((thumb) => {
      if (thumb.dataset.mediaTarget === mediaId) thumb.setAttribute('aria-current', 'true');
      else thumb.removeAttribute('aria-current');
    });
    this.activeMediaId = mediaId;
  }
}

if (!customElements.get('variant-picker')) customElements.define('variant-picker', VariantPicker);
if (!customElements.get('media-gallery')) customElements.define('media-gallery', MediaGallery);
