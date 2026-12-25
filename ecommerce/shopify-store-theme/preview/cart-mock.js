/* Preview only: an in-browser stand-in for Shopify's Cart API (/cart.js, /cart/add.js, /cart/change.js),
   so the AJAX cart drawer works on the static preview. Never shipped with the theme. */
(function () {
  var STORAGE_KEY = 'velloro-preview-cart';
  var catalog = window.__PREVIEW_CATALOG || {};
  var seed = window.__PREVIEW_SEED || [];
  var realFetch = window.fetch.bind(window);

  function load() {
    try {
      var stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
      if (Array.isArray(stored)) return stored;
    } catch (e) {
      /* storage unavailable */
    }
    return seed.slice();
  }
  function save(lines) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch (e) {
      /* storage unavailable */
    }
  }
  function cartJson(lines) {
    var items = lines.map(function (line) {
      var v = catalog[line.variant_id];
      return {
        key: line.variant_id + ':preview',
        id: line.variant_id,
        variant_id: line.variant_id,
        product_id: v.product_id,
        product_title: v.product_title,
        variant_title: v.variant_title,
        product_has_only_default_variant: v.product_has_only_default_variant,
        url: v.url,
        image: v.image,
        quantity: line.quantity,
        price: v.price,
        final_price: v.price,
        final_line_price: v.price * line.quantity,
        original_line_price: v.price * line.quantity,
      };
    });
    return {
      items: items,
      item_count: items.reduce(function (n, i) { return n + i.quantity; }, 0),
      total_price: items.reduce(function (n, i) { return n + i.final_line_price; }, 0),
      currency: 'USD',
    };
  }
  function reply(body, status) {
    return Promise.resolve(new Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }));
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input.url;
    var pathname = new URL(url, window.location.href).pathname;
    var body = init && init.body;
    var lines = load();

    if (/cart\/add\.js$/.test(pathname)) {
      var id;
      var qty;
      if (body instanceof FormData) {
        id = Number(body.get('id'));
        qty = Number(body.get('quantity') || 1);
      } else {
        var parsed = JSON.parse(body);
        id = Number(parsed.items[0].id);
        qty = Number(parsed.items[0].quantity || 1);
      }
      var variant = catalog[id];
      if (!variant) return reply({ status: 404, message: 'Cart Error', description: 'Product not found' }, 404);
      if (!variant.available) {
        return reply({ status: 422, message: 'Cart Error', description: 'This product is sold out.' }, 422);
      }
      var existing = lines.find(function (l) { return l.variant_id === id; });
      if (existing) existing.quantity += qty;
      else lines.push({ variant_id: id, quantity: qty });
      save(lines);
      return reply(cartJson([{ variant_id: id, quantity: qty }]).items[0]);
    }
    if (/cart\/change\.js$/.test(pathname)) {
      var change = JSON.parse(body);
      var variantId = Number(String(change.id).split(':')[0]);
      lines = lines
        .map(function (l) { return l.variant_id === variantId ? { variant_id: l.variant_id, quantity: Number(change.quantity) } : l; })
        .filter(function (l) { return l.quantity > 0; });
      save(lines);
      return reply(cartJson(lines));
    }
    if (/cart(\.html)?\.js$/.test(pathname)) return reply(cartJson(lines));
    return realFetch(input, init);
  };

  function showNote(message) {
    var note = document.createElement('div');
    note.className = 'preview-note';
    note.setAttribute('role', 'status');
    note.textContent = message;
    note.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100;max-width:90vw;padding:12px 18px;border-radius:999px;background:#231a15;color:#fffaf3;font:14px/1.4 sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25)';
    document.body.appendChild(note);
    setTimeout(function () { note.remove(); }, 3200);
  }

  document.addEventListener('submit', function (event) {
    var submitter = event.submitter;
    if (submitter && submitter.name === 'checkout') {
      event.preventDefault();
      showNote('Demo store: checkout opens Shopify Checkout on a live store.');
    } else if (event.target.getAttribute('action') !== 'cart/add' && !event.defaultPrevented && event.target.method === 'post') {
      event.preventDefault();
      showNote('Demo store: this form posts to Shopify on a live store.');
    }
  });
  document.addEventListener('click', function (event) {
    if (event.target.closest('[data-preview-checkout]')) showNote('Demo store: Shopify shows the buyer\u2019s express checkout button here.');
  });

  // Keep the drawer in sync if the visitor changed the demo cart on another page.
  document.addEventListener('DOMContentLoaded', function () {
    var lines = load();
    if (JSON.stringify(lines) === JSON.stringify(seed)) return;
    customElements.whenDefined('cart-drawer').then(function () {
      var drawer = document.querySelector('cart-drawer');
      if (drawer && drawer.render) drawer.render(cartJson(lines));
    });
  });
})();
