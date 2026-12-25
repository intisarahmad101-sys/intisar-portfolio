// Mirrors the window.theme object that layout/theme.liquid prints.
export function installTheme(overrides = {}) {
  window.theme = {
    moneyFormat: '${{amount}}',
    cartType: 'drawer',
    routes: { cartAdd: '/cart/add.js', cartChange: '/cart/change.js', cart: '/cart.js', cartPage: '/cart' },
    freeShippingThreshold: 5000,
    strings: {
      addToCart: 'Add to cart',
      soldOut: 'Sold out',
      unavailable: 'Unavailable',
      cartError: 'Something went wrong. Please try again.',
      freeShippingReached: "You've unlocked free shipping",
      freeShippingRemaining: 'You are [amount] away from free shipping',
      remove: 'Remove',
      quantityFor: 'Quantity for [product]',
      decrease: 'Decrease quantity for [product]',
      increase: 'Increase quantity for [product]',
      cartCount: 'Cart',
    },
    ...overrides,
  };
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
