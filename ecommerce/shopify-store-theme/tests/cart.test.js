import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTheme, jsonResponse } from './setup-theme.js';

installTheme();
const { CartAPI, freeShippingProgress, renderCartItem } = await import('../theme/assets/cart.js');

const line = (overrides = {}) => ({
  key: '111:abc',
  product_id: 1,
  product_title: 'Highland Sunrise',
  variant_title: '250 g / Whole bean',
  product_has_only_default_variant: false,
  url: '/products/highland-sunrise?variant=111',
  image: 'https://cdn.example.com/bag.jpg',
  quantity: 1,
  final_line_price: 1900,
  original_line_price: 1900,
  ...overrides,
});

const cartWith = (items) => ({
  items,
  item_count: items.reduce((n, i) => n + i.quantity, 0),
  total_price: items.reduce((n, i) => n + i.final_line_price, 0),
});

function drawerFixture() {
  document.body.innerHTML = `
    <a href="/cart" id="CartIcon" data-cart-drawer-toggle>Cart
      <span class="cart-count cart-count--empty" data-cart-count><span aria-hidden="true">0</span><span class="visually-hidden">0 items</span></span>
    </a>
    <div data-free-shipping data-threshold="5000">
      <p data-free-shipping-message></p>
      <div data-free-shipping-track role="progressbar" aria-valuenow="0"><span data-free-shipping-fill></span></div>
    </div>
    <cart-drawer id="CartDrawer" data-upsell-product-id="99" inert>
      <div data-cart-close></div>
      <div role="dialog" aria-modal="true" tabindex="-1">
        <h2 id="CartDrawerTitle">Your cart <span data-cart-drawer-count>(0)</span></h2>
        <button type="button" data-cart-close aria-label="Close cart">x</button>
        <div data-cart-empty>Your cart is empty.</div>
        <ul data-cart-items></ul>
        <div data-upsell hidden>Paper filters</div>
        <div data-cart-footer hidden><span data-cart-subtotal>$0.00</span><button>Check out</button></div>
        <p data-cart-error hidden></p>
      </div>
    </cart-drawer>`;
  return document.querySelector('cart-drawer');
}

describe('CartAPI', () => {
  beforeEach(() => installTheme());

  it('posts the product form to /cart/add.js', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ id: 111, quantity: 1 }));
    const form = new FormData();
    form.append('id', '111');
    form.append('quantity', '2');
    await CartAPI.add(form);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/cart/add.js');
    expect(init.method).toBe('POST');
    expect(init.body.get('quantity')).toBe('2');
    expect(init.headers['X-Requested-With']).toBe('XMLHttpRequest');
  });

  it('sends JSON for object items', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}));
    await CartAPI.add({ id: 5, quantity: 3 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ items: [{ id: 5, quantity: 3 }] });
  });

  it('changes a line by key', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(cartWith([])));
    await CartAPI.change('111:abc', 0);
    expect(fetchMock.mock.calls[0][0]).toBe('/cart/change.js');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ id: '111:abc', quantity: 0 });
  });

  it("throws Shopify's error description (e.g. sold out)", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ status: 422, message: 'Cart Error', description: 'All 1 Kiambu AA are in your cart.' }, 422)
    );
    await expect(CartAPI.add({ id: 1 })).rejects.toThrow('All 1 Kiambu AA are in your cart.');
  });

  it('falls back to a generic message when the body is not JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('oops', { status: 500 }));
    await expect(CartAPI.get()).rejects.toThrow('Something went wrong. Please try again.');
  });
});

describe('freeShippingProgress', () => {
  it('reports remaining amount and percentage', () => {
    expect(freeShippingProgress(3600, 5000)).toEqual({ enabled: true, reached: false, remaining: 1400, percent: 72 });
  });
  it('caps at 100% once reached', () => {
    expect(freeShippingProgress(6800, 5000)).toEqual({ enabled: true, reached: true, remaining: 0, percent: 100 });
  });
  it('is disabled with no threshold', () => {
    expect(freeShippingProgress(1000, 0).enabled).toBe(false);
  });
});

describe('renderCartItem', () => {
  it('renders title, variant, price and accessible controls', () => {
    const html = renderCartItem(line({ quantity: 2, final_line_price: 3800, original_line_price: 3800 }), 1, '${{amount}}');
    const el = document.createElement('ul');
    el.innerHTML = html;
    expect(el.querySelector('.cart-item').dataset.key).toBe('111:abc');
    expect(el.querySelector('.cart-item__variant').textContent).toBe('250 g / Whole bean');
    expect(el.querySelector('[data-cart-quantity-input]').value).toBe('2');
    expect(el.querySelector('[data-cart-quantity="plus"]').getAttribute('aria-label')).toBe('Increase quantity for Highland Sunrise');
    expect(el.querySelector('.cart-item__price').textContent).toContain('$38.00');
    expect(el.querySelector('img').getAttribute('src')).toBe('https://cdn.example.com/bag.jpg?width=240');
  });

  it('escapes product data and hides default variant titles', () => {
    const html = renderCartItem(line({ product_title: '<script>x</script>', product_has_only_default_variant: true }), 1);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('cart-item__variant');
  });

  it('shows the original price when discounted', () => {
    const html = renderCartItem(line({ final_line_price: 1500, original_line_price: 1900 }), 1);
    expect(html).toContain('<s class="cart-item__original">$19.00</s>');
  });
});

describe('<cart-drawer>', () => {
  beforeEach(() => installTheme());
  afterEach(() => vi.useRealTimers());

  it('renders a cart: items, subtotal, count, shipping bar and upsell', () => {
    const drawer = drawerFixture();
    drawer.render(cartWith([line(), line({ key: '222:def', product_id: 2, product_title: 'Midnight Ember', final_line_price: 1700 })]));

    expect(drawer.querySelectorAll('.cart-item')).toHaveLength(2);
    expect(drawer.querySelector('[data-cart-subtotal]').textContent).toBe('$36.00');
    expect(drawer.querySelector('[data-cart-drawer-count]').textContent).toBe('(2)');
    expect(drawer.querySelector('[data-cart-empty]').hidden).toBe(true);
    expect(drawer.querySelector('[data-cart-footer]').hidden).toBe(false);
    expect(drawer.querySelector('[data-upsell]').hidden).toBe(false);

    const bubble = document.querySelector('[data-cart-count]');
    expect(bubble.classList.contains('cart-count--empty')).toBe(false);
    expect(bubble.querySelector('[aria-hidden]').textContent).toBe('2');
    expect(bubble.querySelector('.visually-hidden').textContent).toBe('2 items');

    expect(document.querySelector('[data-free-shipping-message]').textContent).toBe('You are $14.00 away from free shipping');
    expect(document.querySelector('[data-free-shipping-fill]').style.width).toBe('72%');
    expect(document.querySelector('[data-free-shipping-track]').getAttribute('aria-valuenow')).toBe('72');
  });

  it('hides the upsell once that product is in the cart, and shows the empty state', () => {
    const drawer = drawerFixture();
    drawer.render(cartWith([line({ product_id: 99, final_line_price: 6000 })]));
    expect(drawer.querySelector('[data-upsell]').hidden).toBe(true);
    expect(document.querySelector('[data-free-shipping-message]').textContent).toBe("You've unlocked free shipping");

    drawer.render(cartWith([]));
    expect(drawer.querySelector('[data-cart-empty]').hidden).toBe(false);
    expect(drawer.querySelector('[data-cart-footer]').hidden).toBe(true);
    expect(drawer.querySelector('[data-upsell]').hidden).toBe(true);
  });

  it('opens from the header toggle, traps focus, and closes on Escape returning focus', () => {
    const drawer = drawerFixture();
    const toggle = document.getElementById('CartIcon');
    toggle.focus();
    toggle.click();
    expect(drawer.classList.contains('is-open')).toBe(true);
    expect(drawer.hasAttribute('inert')).toBe(false);
    expect(document.body.classList.contains('is-locked')).toBe(true);
    expect(document.activeElement).toBe(drawer.querySelector('[role="dialog"]'));

    drawer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(drawer.classList.contains('is-open')).toBe(false);
    expect(drawer.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  it('closes from the close button and overlay', () => {
    const drawer = drawerFixture();
    drawer.open();
    drawer.querySelector('button[data-cart-close]').click();
    expect(drawer.isOpen).toBe(false);
    drawer.open();
    drawer.querySelector('div[data-cart-close]').click();
    expect(drawer.isOpen).toBe(false);
  });

  it('debounces quantity steppers into one /cart/change.js call', async () => {
    vi.useFakeTimers();
    const drawer = drawerFixture();
    drawer.render(cartWith([line()]));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(cartWith([line({ quantity: 3, final_line_price: 5700 })])));

    const plus = drawer.querySelector('[data-cart-quantity="plus"]');
    plus.click();
    plus.click();
    expect(drawer.querySelector('[data-cart-quantity-input]').value).toBe('3');
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ id: '111:abc', quantity: 3 });
    expect(drawer.querySelector('[data-cart-subtotal]').textContent).toBe('$57.00');
  });

  it('removes a line immediately', async () => {
    const drawer = drawerFixture();
    drawer.render(cartWith([line()]));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(cartWith([])));
    drawer.querySelector('[data-cart-remove]').click();
    await vi.waitFor(() => expect(drawer.querySelectorAll('.cart-item')).toHaveLength(0));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ id: '111:abc', quantity: 0 });
  });

  it('shows the error and resyncs when a change fails', async () => {
    const drawer = drawerFixture();
    drawer.render(cartWith([line()]));
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ status: 422, description: 'Only 2 left in stock.' }, 422))
      .mockResolvedValueOnce(jsonResponse(cartWith([line()])));
    await drawer.changeLine('111:abc', 5);
    const error = drawer.querySelector('[data-cart-error]');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('Only 2 left in stock.');
    expect(drawer.querySelector('[data-cart-quantity-input]').value).toBe('1');
  });
});

describe('<product-form>', () => {
  function formFixture() {
    const drawer = drawerFixture();
    document.body.insertAdjacentHTML(
      'beforeend',
      `<product-form>
        <form action="/cart/add" method="post"><input type="hidden" name="id" value="111"><input name="quantity" value="1">
          <button type="submit" name="add">Add to cart</button><p data-form-error hidden></p>
        </form>
      </product-form>`
    );
    return { drawer, form: document.querySelector('product-form form') };
  }

  beforeEach(() => installTheme());

  it('adds with AJAX, re-renders and opens the drawer', async () => {
    const { drawer, form } = formFixture();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse(line()))
      .mockResolvedValueOnce(jsonResponse(cartWith([line()])));

    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(drawer.isOpen).toBe(true));
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/cart/add.js', '/cart.js']);
    expect(drawer.querySelectorAll('.cart-item')).toHaveLength(1);
    expect(form.querySelector('button').hasAttribute('aria-disabled')).toBe(false);
  });

  it('shows the Cart API error next to the button', async () => {
    const { drawer, form } = formFixture();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ status: 422, description: 'This product is sold out.' }, 422));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const error = form.querySelector('[data-form-error]');
    await vi.waitFor(() => expect(error.hidden).toBe(false));
    expect(error.textContent).toBe('This product is sold out.');
    expect(drawer.isOpen).toBe(false);
  });

  it('lets the browser post normally when the cart type is "page"', () => {
    installTheme({ cartType: 'page' });
    const { form } = formFixture();
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
