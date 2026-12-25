// Demo store data for the static preview. Velloro Coffee Roasters is a fictional brand;
// products, prices and stock levels are sample data shaped like Shopify's Liquid objects.

export const shop = {
  name: 'Velloro Coffee Roasters',
  description: 'Small-batch specialty coffee, roasted twice a week and shipped fresh.',
  money_format: '${{amount}}',
  money_with_currency_format: '${{amount}} USD',
  customer_accounts_enabled: true,
  enabled_payment_types: ['visa', 'master', 'american_express', 'paypal', 'apple_pay', 'google_pay'],
  password_message: '',
  shipping_policy: { body: '', url: '' },
};

const coffeeSizes = [
  { value: '250 g', price: 0 },
  { value: '500 g', factor: 1.8 },
  { value: '1 kg', factor: 3.3 },
];
const grinds = ['Whole bean', 'Espresso', 'Filter', 'French press'];

// art: options passed to the SVG generators in art.mjs
export const coffees = [
  {
    handle: 'highland-sunrise',
    title: 'Highland Sunrise',
    origin: 'Ethiopia',
    region: 'Yirgacheffe',
    roast: 'Light',
    process: 'Washed',
    notes: 'Jasmine, bergamot, white peach',
    price: 1900,
    label: '#d39a3a',
    bg: '#f1e2c4',
    soldOut: [['1 kg', 'French press']],
    description:
      '<p>A floral, tea-like washed coffee from smallholder farms around Yirgacheffe, grown at 1,900 to 2,100 meters. Bright citrus up front, a soft peach sweetness as it cools.</p><p><strong>Producer:</strong> Konga washing station<br><strong>Process:</strong> Washed<br><strong>Harvest:</strong> November to January</p>',
  },
  {
    handle: 'midnight-ember-espresso',
    title: 'Midnight Ember Espresso',
    origin: 'Brazil and Guatemala',
    region: 'Blend',
    roast: 'Dark',
    process: 'Natural and washed',
    notes: 'Dark chocolate, molasses, toasted almond',
    price: 1700,
    label: '#3b2a4a',
    bg: '#e6dde6',
    description:
      '<p>Our house espresso: a natural Brazil for body and a washed Guatemala for structure. Syrupy on its own and sweet through milk.</p><p><strong>Recipe:</strong> 18 g in, 38 g out, 28 to 32 seconds.</p>',
  },
  {
    handle: 'huila-red-honey',
    title: 'Huila Red Honey',
    origin: 'Colombia',
    region: 'Huila',
    roast: 'Medium',
    process: 'Red honey',
    notes: 'Red apple, panela, cacao nib',
    price: 1800,
    compareAt: 2200,
    label: '#b4472e',
    bg: '#f2dad0',
    description:
      '<p>Honey-processed coffee from a family farm in southern Huila. Juicy red apple acidity with a deep brown-sugar finish. Limited end-of-season pricing.</p>',
  },
  {
    handle: 'kiambu-aa',
    title: 'Kiambu AA',
    origin: 'Kenya',
    region: 'Kiambu',
    roast: 'Light',
    process: 'Washed',
    notes: 'Blackcurrant, grapefruit, cane sugar',
    price: 2100,
    label: '#2f6b4f',
    bg: '#d9e7dd',
    allSoldOut: true,
    description: '<p>A vivid, juicy AA lot from cooperative farms in Kiambu county. The next harvest arrives in spring.</p>',
  },
  {
    handle: 'sumatra-lintong',
    title: 'Sumatra Lintong',
    origin: 'Indonesia',
    region: 'Lintong',
    roast: 'Dark',
    process: 'Wet hulled',
    notes: 'Cedar, dark cocoa, clove',
    price: 1800,
    label: '#2e4e5e',
    bg: '#d6e2e6',
    description: '<p>Full-bodied and earthy, wet-hulled around Lake Toba. Built for French press and cold milk drinks.</p>',
  },
  {
    handle: 'huehuetenango-decaf',
    title: 'Huehuetenango Decaf',
    origin: 'Guatemala',
    region: 'Huehuetenango',
    roast: 'Medium',
    process: 'Swiss Water decaf',
    notes: 'Milk chocolate, hazelnut, caramel',
    price: 1800,
    label: '#a8683d',
    bg: '#f0e2d3',
    description: '<p>Decaffeinated with water only, no solvents, so the chocolate and nut sweetness stays intact. Great any time of day.</p>',
  },
  {
    handle: 'morning-ritual-blend',
    title: 'Morning Ritual Blend',
    origin: 'Colombia and Ethiopia',
    region: 'Blend',
    roast: 'Medium',
    process: 'Washed',
    notes: 'Brown sugar, orange, cocoa',
    price: 1600,
    label: '#7a4b33',
    bg: '#ecdfd2',
    description: '<p>An easy, balanced everyday coffee that works in any brewer, from drip machines to AeroPress.</p>',
  },
  {
    handle: 'cold-brew-blend',
    title: 'Cold Brew Blend',
    origin: 'Brazil and Colombia',
    region: 'Blend',
    roast: 'Medium-dark',
    process: 'Natural and washed',
    notes: 'Cocoa, cherry cola, malt',
    price: 1700,
    label: '#4a6fa5',
    bg: '#dde5f0',
    coarseOnly: true,
    description: '<p>Pre-ground coarse for cold brew. Steep 100 g in 1 liter of cold water for 16 hours, then dilute 1:1.</p>',
  },
];

export const gear = [
  {
    handle: 'ceramic-pour-over-dripper',
    title: 'Ceramic Pour-Over Dripper',
    type: 'Brewing gear',
    price: 3200,
    notes: 'Glazed porcelain, fits size 02 filters',
    colors: [
      { name: 'Chalk', color: '#f2ede6', bg: '#e8ded2' },
      { name: 'Charcoal', color: '#3a3633', bg: '#e2dcd5' },
      { name: 'Terracotta', color: '#c0643d', bg: '#efdfd3', soldOut: true },
    ],
    art: 'dripper',
    description:
      '<p>A ribbed porcelain cone that keeps an even flow for one to two cups. Dishwasher safe.</p><ul><li>Fits size 02 cone filters</li><li>Brews 1 to 2 cups</li><li>Height 9 cm</li></ul>',
  },
  {
    handle: 'stoneware-mug',
    title: 'Stoneware Mug',
    type: 'Drinkware',
    price: 2400,
    notes: 'Hand-glazed, 350 ml',
    colors: [
      { name: 'Oat', color: '#cdb89c', bg: '#e3e6e0' },
      { name: 'Espresso', color: '#4a3326', bg: '#e8e0d6' },
    ],
    art: 'mug',
    description: '<p>A heavy, hand-glazed stoneware mug that keeps coffee warm. 350 ml. Microwave and dishwasher safe.</p>',
  },
  {
    handle: 'hand-burr-grinder',
    title: 'Hand Burr Grinder',
    type: 'Brewing gear',
    price: 7900,
    compareAt: 8900,
    notes: 'Steel burrs, 24 grind settings',
    art: 'grinder',
    bg: '#e5ddd3',
    description: '<p>Conical stainless-steel burrs and 24 click settings, from espresso to French press. Holds 30 g of beans.</p>',
  },
  {
    handle: 'gooseneck-kettle',
    title: 'Gooseneck Kettle',
    type: 'Brewing gear',
    price: 6400,
    notes: '900 ml, precise pour spout',
    art: 'kettle',
    bg: '#e2ddd6',
    description: '<p>A matte black stovetop kettle with a slim spout for slow, controlled pours. 900 ml.</p>',
  },
  {
    handle: 'paper-filters',
    title: 'Paper Filters, Size 02',
    type: 'Brewing gear',
    price: 800,
    notes: 'Pack of 100, unbleached',
    art: 'filters',
    bg: '#ece4d8',
    description: '<p>Unbleached cone filters that fit our ceramic dripper. Rinse before brewing. Pack of 100.</p>',
  },
  {
    handle: 'roasters-gift-box',
    title: "Roaster's Gift Box",
    type: 'Gifts',
    price: 4500,
    notes: 'Two 250 g bags and a tasting card',
    art: 'gift',
    bg: '#eadfd2',
    description: '<p>Two seasonal single origins chosen by our roasters, with a tasting card and brew guide, in a gift-ready box.</p>',
  },
];

export const collectionsDef = [
  {
    handle: 'coffee',
    title: 'Coffee',
    description: '<p>Single origins and blends, roasted every Tuesday and Friday. Pick your grind on the product page, or buy whole bean for the freshest cup.</p>',
    products: coffees.map((c) => c.handle),
  },
  {
    handle: 'single-origin',
    title: 'Single origin',
    description: '<p>Traceable lots from one farm, cooperative or washing station.</p>',
    products: ['highland-sunrise', 'huila-red-honey', 'kiambu-aa', 'sumatra-lintong', 'huehuetenango-decaf'],
  },
  {
    handle: 'blends',
    title: 'Blends',
    description: '<p>Balanced, dependable coffees for espresso, filter and cold brew.</p>',
    products: ['midnight-ember-espresso', 'morning-ritual-blend', 'cold-brew-blend'],
  },
  {
    handle: 'brewing-gear',
    title: 'Brewing gear',
    description: '<p>The tools we use at the roastery, chosen to bring out the best in every bag.</p>',
    products: ['ceramic-pour-over-dripper', 'hand-burr-grinder', 'gooseneck-kettle', 'stoneware-mug', 'paper-filters'],
  },
  {
    handle: 'best-sellers',
    title: 'Best sellers',
    description: '<p>The coffees and gear our regulars come back for.</p>',
    products: ['highland-sunrise', 'midnight-ember-espresso', 'huila-red-honey', 'ceramic-pour-over-dripper'],
  },
  {
    handle: 'gifts',
    title: 'Gifts',
    description: '<p>Ready-to-give boxes and brewing gear for the coffee lovers in your life.</p>',
    products: ['roasters-gift-box', 'stoneware-mug', 'hand-burr-grinder', 'morning-ritual-blend'],
  },
];

export { coffeeSizes, grinds };

export const pages = [
  {
    handle: 'brew-guide',
    title: 'Brew guide',
    content:
      '<p>Fresh coffee is forgiving, but a few habits make a big difference. These are the starting recipes we use at the roastery.</p><h2>Pour-over</h2><p>15 g of medium-fine coffee, 250 g of water at 94 &deg;C. Bloom with 40 g for 40 seconds, then pour slowly in circles to finish by 3:00.</p><h2>French press</h2><p>30 g of coarse coffee, 500 g of water just off the boil. Stir, steep for 4 minutes, break the crust, skim, then press gently.</p><h2>Espresso</h2><p>18 g in, 36 to 40 g out in 28 to 32 seconds. Grind finer if it runs fast, coarser if it runs slow.</p>',
  },
  {
    handle: 'our-story',
    title: 'Our story',
    content:
      '<p>Velloro started as a single 12 kg roaster in a rented garage. We still roast every batch by hand and taste every roast before it ships.</p><p>We buy from the same growers year after year and publish the farm, process and harvest on every bag.</p>',
  },
];

export const menus = {
  'main-menu': [
    {
      title: 'Shop',
      url: 'collection-coffee.html',
      links: [
        {
          title: 'Coffee',
          url: 'collection-coffee.html',
          links: [
            { title: 'Single origin', url: 'collection-single-origin.html' },
            { title: 'Blends', url: 'collection-blends.html' },
            { title: 'Espresso', url: 'product-midnight-ember-espresso.html' },
            { title: 'Decaf', url: 'product-huehuetenango-decaf.html' },
          ],
        },
        {
          title: 'Brewing gear',
          url: 'collection-brewing-gear.html',
          links: [
            { title: 'Pour-over drippers', url: 'product-ceramic-pour-over-dripper.html' },
            { title: 'Grinders', url: 'product-hand-burr-grinder.html' },
            { title: 'Kettles', url: 'product-gooseneck-kettle.html' },
            { title: 'Filters', url: 'product-paper-filters.html' },
          ],
        },
        {
          title: 'Collections',
          url: 'collections.html',
          links: [
            { title: 'Best sellers', url: 'collection-best-sellers.html' },
            { title: 'Gifts', url: 'collection-gifts.html' },
            { title: 'All collections', url: 'collections.html' },
          ],
        },
      ],
    },
    {
      title: 'Coffee',
      url: 'collection-coffee.html',
      links: [
        { title: 'Single origin', url: 'collection-single-origin.html' },
        { title: 'Blends', url: 'collection-blends.html' },
        { title: 'All coffee', url: 'collection-coffee.html' },
      ],
    },
    { title: 'Brewing gear', url: 'collection-brewing-gear.html' },
    { title: 'Gifts', url: 'collection-gifts.html' },
    { title: 'Brew guide', url: 'page-brew-guide.html' },
  ],
  footer: [
    { title: 'All coffee', url: 'collection-coffee.html' },
    { title: 'Single origin', url: 'collection-single-origin.html' },
    { title: 'Brewing gear', url: 'collection-brewing-gear.html' },
    { title: 'Gifts', url: 'collection-gifts.html' },
  ],
  help: [
    { title: 'Brew guide', url: 'page-brew-guide.html' },
    { title: 'Our story', url: 'page-our-story.html' },
    { title: 'Search', url: 'search.html' },
  ],
};

// The demo cart shown on every preview page (and seeded into the in-browser cart mock).
export const seedCart = [
  { handle: 'highland-sunrise', options: ['250 g', 'Whole bean'], quantity: 1 },
  { handle: 'midnight-ember-espresso', options: ['250 g', 'Espresso'], quantity: 1 },
];
