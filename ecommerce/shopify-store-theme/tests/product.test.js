import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installTheme } from './setup-theme.js';

installTheme();
const { findVariant, getAvailableValues } = await import('../theme/assets/product.js');

const variants = [
  { id: 1, options: ['250 g', 'Whole bean'], price: 1900, compare_at_price: null, available: true, featured_media_id: null },
  { id: 2, options: ['250 g', 'Espresso'], price: 1900, compare_at_price: null, available: true, featured_media_id: null },
  { id: 3, options: ['1 kg', 'Whole bean'], price: 6300, compare_at_price: 7000, available: true, featured_media_id: 502 },
  { id: 4, options: ['1 kg', 'Espresso'], price: 6300, compare_at_price: null, available: false, featured_media_id: null },
];

describe('findVariant', () => {
  it('matches all selected options', () => {
    expect(findVariant(variants, ['1 kg', 'Whole bean']).id).toBe(3);
    expect(findVariant(variants, ['500 g', 'Whole bean'])).toBeUndefined();
  });
});

describe('getAvailableValues', () => {
  it('lists values with stock for the first option', () => {
    expect([...getAvailableValues(variants, ['1 kg', 'Espresso'], 0)]).toEqual(['250 g', '1 kg']);
  });
  it('depends on earlier selections for later options', () => {
    expect([...getAvailableValues(variants, ['1 kg', 'Espresso'], 1)]).toEqual(['Whole bean']);
    expect([...getAvailableValues(variants, ['250 g', 'Espresso'], 1)]).toEqual(['Whole bean', 'Espresso']);
  });
});

function fixture() {
  document.body.innerHTML = `
    <div class="product">
      <media-gallery>
        <ul>
          <li data-media-id="501" class="is-active">a</li>
          <li data-media-id="502" hidden>b</li>
        </ul>
        <button data-media-target="501" aria-current="true">1</button>
        <button data-media-target="502">2</button>
      </media-gallery>
      <div id="Price-main">
        <div class="price" data-price>
          <span data-price-current>$19.00</span>
          <span class="price__compare" hidden><s data-price-compare></s></span>
        </div>
      </div>
      <variant-picker data-section="main" data-form="ProductForm-main" data-url="/products/highland-sunrise">
        <fieldset>
          <legend>Size: <span data-selected-value>250 g</span></legend>
          <input type="radio" name="Size" value="250 g" id="s1" checked><label for="s1">250 g<span data-unavailable-label hidden></span></label>
          <input type="radio" name="Size" value="1 kg" id="s2"><label for="s2">1 kg<span data-unavailable-label hidden></span></label>
        </fieldset>
        <fieldset>
          <legend>Grind: <span data-selected-value>Whole bean</span></legend>
          <input type="radio" name="Grind" value="Whole bean" id="g1" checked><label for="g1">Whole bean<span data-unavailable-label hidden></span></label>
          <input type="radio" name="Grind" value="Espresso" id="g2"><label for="g2">Espresso<span data-unavailable-label hidden></span></label>
        </fieldset>
        <script type="application/json" data-variants>${JSON.stringify(variants)}</script>
      </variant-picker>
      <form id="ProductForm-main">
        <input type="hidden" name="id" value="1">
        <button type="submit" data-add-button><span data-add-label>Add to cart</span></button>
      </form>
    </div>`;
  return document.querySelector('variant-picker');
}

function choose(id) {
  const input = document.getElementById(id);
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('<variant-picker>', () => {
  beforeEach(async () => {
    installTheme();
    await import('../theme/assets/product.js');
  });

  it('updates the variant id, price, compare-at price, URL and image', () => {
    const picker = fixture();
    const replaceState = vi.spyOn(window.history, 'replaceState');
    const events = [];
    picker.addEventListener('variant:change', (e) => events.push(e.detail.variant.id));

    choose('s2');

    expect(document.querySelector('[name="id"]').value).toBe('3');
    expect(document.querySelector('[data-price-current]').textContent).toBe('$63.00');
    expect(document.querySelector('[data-price-compare]').textContent).toBe('$70.00');
    expect(document.querySelector('.price__compare').hidden).toBe(false);
    expect(document.querySelector('[data-price]').classList.contains('price--on-sale')).toBe(true);
    expect(replaceState).toHaveBeenCalledWith({}, '', '/products/highland-sunrise?variant=3');
    expect(document.querySelector('[data-media-id="502"]').hidden).toBe(false);
    expect(document.querySelector('[data-media-id="501"]').hidden).toBe(true);
    expect(document.querySelector('[data-selected-value]').textContent).toBe('1 kg');
    expect(events).toEqual([3]);
  });

  it('shows the sold-out state and marks unavailable values', () => {
    fixture();
    choose('s2');
    choose('g2');

    const button = document.querySelector('[data-add-button]');
    expect(button.disabled).toBe(true);
    expect(button.textContent.trim()).toBe('Sold out');
    expect(document.querySelector('[name="id"]').value).toBe('4');
    expect(document.querySelector('[data-price]').classList.contains('price--sold-out')).toBe(true);
    expect(document.querySelector('.price__compare').hidden).toBe(true);
    expect(document.getElementById('g2').classList.contains('is-unavailable')).toBe(true);
    expect(document.querySelector('label[for="g2"] [data-unavailable-label]').hidden).toBe(false);

    choose('g1');
    expect(button.disabled).toBe(false);
    expect(button.textContent.trim()).toBe('Add to cart');
  });

  it('shows "Unavailable" for a combination that does not exist', () => {
    const picker = fixture();
    picker.variants = variants.filter((v) => v.id !== 4);
    choose('s2');
    choose('g2');
    const button = document.querySelector('[data-add-button]');
    expect(button.disabled).toBe(true);
    expect(button.textContent.trim()).toBe('Unavailable');
  });
});

describe('<media-gallery>', () => {
  it('switches images from thumbnails and arrow keys', () => {
    fixture();
    const [first, second] = document.querySelectorAll('[data-media-target]');
    second.click();
    expect(second.getAttribute('aria-current')).toBe('true');
    expect(first.hasAttribute('aria-current')).toBe(false);
    expect(document.querySelector('[data-media-id="502"]').classList.contains('is-active')).toBe(true);

    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(first);
    expect(document.querySelector('[data-media-id="501"]').hidden).toBe(false);
  });
});
