# Websites and Web Applications

46 working website and web-app builds across 32 industries, all live and phone-friendly. They're concept builds for fictional businesses, made to show what a real client site does: online booking, live calculators, carts, seat maps, quote builders, client areas and AI assistants, not just pages of text.

**Live gallery:** https://calvyrn.github.io/portfolio/  ·  **Source:** https://github.com/calvyrn/portfolio

| Tier | Count | What it means |
|---|---|---|
| High-end 3D | 31 | real 360° photo walk-throughs that move with scroll, depth-3D photos, WebGL product models, scroll-scrubbed image sequences |
| Medium | 13 | multi-section sites with a working business feature (booking grid, calculator, cart, quote form) |
| Simple | 2 | fast one-page sites for a local business |

## How they're built

- **Real photos, not cartoon 3D.** Equirectangular 360° photos rendered on a sphere with three.js; scroll drives the camera between keyframes and crossfades between rooms. Depth maps generated offline turn single photos into a parallax 3D scene.
- **Smooth, controlled motion.** One scroll owner (Lenis), every value eased with frame-rate-independent damping, WebGL scenes created just before they enter the viewport and paused off-screen, `prefers-reduced-motion` respected.
- **Features that work.** Booking grids, price calculators, seat pickers and carts compute live, and every error message says how to fix it.
- **Shipped to a standard.** Each site is tested at desktop and mobile sizes with zero console errors and no horizontal overflow, with a Lighthouse mobile target of Performance ≥ 70 and Accessibility/SEO ≥ 90. Images are lazy-loaded with `srcset`.

## All builds by industry

### Accounting

| Build | Tier | What it does |
|---|---|---|
| [CPA firm with a client portal](https://calvyrn.github.io/portfolio/sites/accounting-portal/) | Medium | Demo client portal: tax document checklist with in-browser uploads, a status tracker, CPA messages, e-sign and a 2027 deadline countdown. |

### Architecture

| Build | Tier | What it does |
|---|---|---|
| [Architecture studio with a scroll-built 3D house](https://calvyrn.github.io/portfolio/sites/architecture-studio/) | High-end 3D | A concrete-and-glass house assembles floor by floor, orbits and slides into golden-hour light as you scroll. |

### Auto repair

| Build | Tier | What it does |
|---|---|---|
| [Auto shop with repair tracking](https://calvyrn.github.io/portfolio/sites/auto-repair/) | Medium | Book a drop-off, then track the car by RO number and approve or decline each estimate line from your phone. |
| [Car workshop with fixed prices and bay booking](https://calvyrn.github.io/portfolio/sites/auto-service/) | High-end 3D | Follow a car through a real workshop in 360°, with a job card that ticks off each stage as you scroll. Fixed service prices by car size, add-ons, a bay-by-time booking grid and a 3D photo of a brake disc. |

### Automotive

| Build | Tier | What it does |
|---|---|---|
| [Paint protection studio with a photoreal 3D car](https://calvyrn.github.io/portfolio/sites/detailing-studio/) | High-end 3D | A photoreal 3D sports car in a studio, lit by a real HDRI. Pick a paint and the car repaints itself while the site's accent follows; scrolling moves the camera through correction, ceramic, PPF and desert-climate chapters. Live estimate builder with drop-off booking. |

### Beauty

| Build | Tier | What it does |
|---|---|---|
| [Skincare brand with a 3D glass bottle and shop](https://calvyrn.github.io/portfolio/sites/skincare-brand/) | High-end 3D | A 3D serum bottle turns and changes colour across three products as you scroll, above a mini shop, demo checkout and routine quiz. |

### Culture

| Build | Tier | What it does |
|---|---|---|
| [Natural history museum with timed tickets](https://calvyrn.github.io/portfolio/sites/natural-history-museum/) | High-end 3D | Scroll from the mammal hall into the ribs of a real whale skeleton and on to the fish gallery, all in real 360° photos with specimen labels that appear as you go. Timed entry tickets with live capacity, ticket types and a family price. |

### Dental

| Build | Tier | What it does |
|---|---|---|
| [Dental practice with online booking](https://calvyrn.github.io/portfolio/sites/dental-booking/) | Medium | Booking-first site: reason, day and live time slots, details and confirmation in under a minute, plus an after-hours assistant example. |

### Education

| Build | Tier | What it does |
|---|---|---|
| [Music school with a recital hall and piano salon](https://calvyrn.github.io/portfolio/sites/conservatory/) | High-end 3D | Scroll from the back of a real recital hall to its pipe organ, then into a sunlit piano salon. Lesson planner (instrument, age, length) with term and 3-payment pricing, teacher card, free trial slot grid with validation and recital RSVPs. |
| [Woodworking school and maker space in real 360°](https://calvyrn.github.io/portfolio/sites/woodworking-school/) | High-end 3D | Scroll from the machine shop into an old mill loft in real 360° photos. Course cards with dates and seats left, a woodturning depth-3D band, membership tiers and a booking form that checks availability. |

### Entertainment

| Build | Tier | What it does |
|---|---|---|
| [Community theatre where the curtain rises as you scroll](https://calvyrn.github.io/portfolio/sites/theater/) | High-end 3D | Walk down the aisle of a real 480-seat theatre in 360°, past the orchestra pit, until the red curtain dissolves into the stage set. Season builder with seat zones, seats per show and live 15% and 25% season discounts. |
| [Independent cinema with a seat picker](https://calvyrn.github.io/portfolio/sites/cinema/) | High-end 3D | Walk from the foyer bar into a real picture house in 360°. Showtimes by day, a seat map with love seats in the back row, snacks added to the order, and a 3D photo of the old projector. |

### Events

| Build | Tier | What it does |
|---|---|---|
| [Expo and convention centre with 360° site visits and a layout planner](https://calvyrn.github.io/portfolio/sites/event-venue/) | High-end 3D | Walk three real halls in 360° as you scroll, with live specs for each. A layout planner draws a to-scale floor plan for theatre, banquet, classroom or expo booths and checks the fit; then an instant estimate with hall recommendation. |

### Fashion

| Build | Tier | What it does |
|---|---|---|
| [Occasion-wear label with a motion hero and scroll lookbook](https://calvyrn.github.io/portfolio/sites/eastern-wear-motion/) | High-end 3D | Live silk shader hero, pinned sideways lookbook, scroll zoom into the embroidery, and a working bag with try-on booking. |

### Fitness

| Build | Tier | What it does |
|---|---|---|
| [Climbing and strength gym in real 360° with a free-session booking](https://calvyrn.github.io/portfolio/sites/climbing-gym/) | High-end 3D | Look up the real bouldering wall as you scroll, then cross into the strength floor, all in 360° photos. Colour-graded routes explained, a filterable class timetable, student pricing and a free first session picker. |
| [Judo and wrestling club with a family membership calculator](https://calvyrn.github.io/portfolio/sites/judo-club/) | High-end 3D | Turn around a real sunlit sports hall in 360°: wall bars, ropes, then the mats. Colour-coded timetable with age filters, a family membership builder with sibling discounts and gi purchase, and a free-class form that checks the age fits the class. |
| [Squash club with a live court grid and box league](https://calvyrn.github.io/portfolio/sites/squash-club/) | High-end 3D | Step onto a real squash court in 360° and look up at the gallery, then into the clubhouse. A court booking grid with peak pricing, a sortable box-league table, coaching and membership plans. |

### Food & drink

| Build | Tier | What it does |
|---|---|---|
| [Coffee roastery with a 3D cup and subscriptions](https://calvyrn.github.io/portfolio/sites/coffee-roastery/) | High-end 3D | A steaming 3D cup among coffee beans; on scroll beans pour, the camera dives into the cup and the roast darkens, then a subscription builder. |

### Furniture

| Build | Tier | What it does |
|---|---|---|
| [Made-to-order sofa studio with a photoreal 3D room](https://calvyrn.github.io/portfolio/sites/upholstery/) | High-end 3D | A photoreal 3D living room with a curved velvet sofa. Pick a velvet and the sofa re-dyes with true sheen; size and legs update the price and add to bag. Scroll chapters on fabric, frame and details, then free swatch requests by post. |
| [Custom joinery: walk through finished rooms in 360°](https://calvyrn.github.io/portfolio/sites/woodworking-showroom-360/) | High-end 3D | Scroll through a sunlit kitchen, a pine-lined attic and a stair hall in real 360° photos, with each room's woodwork named. Tap hotspots in the tour for the wood and finish, filter projects and read their stories, see "from" prices and send a quote with rooms and photos. |
| [Woodworking company: bright, photo-led and built around its logo](https://calvyrn.github.io/portfolio/sites/woodworking-bright-craftsman/) | Medium | A slow crossfade through four finished kitchens and dining rooms, services with real photos and "from" prices, a sticky recent-work list, real wood-grain close-ups, a before/after refinishing slider, a filterable portfolio with project stories and a quote form with rooms, budget and photos. |

### HVAC

| Build | Tier | What it does |
|---|---|---|
| [24/7 HVAC with a troubleshooter](https://calvyrn.github.io/portfolio/sites/hvac-emergency/) | Medium | Giant tap-to-call number and a What is wrong troubleshooter that walks through safe checks before booking an arrival window. |
| [Heat pump installer with an exploded 3D unit](https://calvyrn.github.io/portfolio/sites/heatpump-exploded/) | High-end 3D | Scroll takes a 3D heat pump apart part by part with tracked labels, then an honest running-cost calculator feeds the estimate booking. |

### Home cleaning

| Build | Tier | What it does |
|---|---|---|
| [Home cleaning with instant price calculator](https://calvyrn.github.io/portfolio/sites/cleaning-quote/) | Medium | Cleaning company site where an instant price calculator flows into date, arrival window and booking confirmation. |

### Hospitality

| Build | Tier | What it does |
|---|---|---|
| [Boutique hotel with direct booking](https://calvyrn.github.io/portfolio/sites/boutique-hotel/) | Medium | A 22-room Savannah hotel with direct booking: dates, guests, room rates, a live total and a late-checkout perk. |
| [Country house hotel with direct booking](https://calvyrn.github.io/portfolio/sites/country-house-hotel/) | High-end 3D | Scroll from the drawing room into the garden twin and the new-wing king in real 360° photos, with a room card for each. Walk any room in the tour, then book direct with nights, meal plans and the book-direct saving worked out live. |
| [Holiday homes company with live dates, full pricing and an owner income estimator](https://calvyrn.github.io/portfolio/sites/holiday-homes/) | High-end 3D | Six Dubai holiday homes, from a Burj Khalifa view apartment to a glass cabin in the Hatta mountains, brought to life in a scroll-driven 3D photo sequence. Each home has a full detail sheet: gallery, room specs, amenities, neighbourhood distances and house rules. Search by dates and guests, see the full price with cleaning, Tourism Dirham and VAT, pick nights on a live calendar, walk the cabin in a real 360° photo, and estimate what an owner's home could earn. |
| [Lake lodge with a walk-through 360° room tour](https://calvyrn.github.io/portfolio/sites/lodge-tour/) | High-end 3D | Drag to look around every room in 360°, follow arrows from room to room, then book direct with live nightly totals. |
| [Seaview rental suite you walk through in real 360°](https://calvyrn.github.io/portfolio/sites/seaview-suite/) | High-end 3D | Scroll and you walk through the actual suite in real 360° photos: past the bed, through the sliding door and out onto the deck over the sea. Depth-3D photos, a full 360° tour with room hotspots, and a direct-booking card with live nightly totals. |

### Jewelry

| Build | Tier | What it does |
|---|---|---|
| [Engagement ring designer in real-time 3D](https://calvyrn.github.io/portfolio/sites/ring-builder/) | High-end 3D | Pick shape, carat, lab or natural, metal and band; the 3D ring and the price update instantly, and the design can be shared or sent to the bench. |

### Landscaping

| Build | Tier | What it does |
|---|---|---|
| [Landscaper with project gallery and estimate form](https://calvyrn.github.io/portfolio/sites/landscaping-simple/) | Simple | Image-led landscaper site with a captioned project gallery and a short free-estimate form with optional photos that stay on the device. |

### Legal

| Build | Tier | What it does |
|---|---|---|
| [Law firm with 24/7 guided intake](https://calvyrn.github.io/portfolio/sites/law-intake/) | Medium | Four-step case review (type, date, story, contact) with progress, validation and a clear what-happens-next section; after-hours assistant that never gives legal advice. |

### Logistics

| Build | Tier | What it does |
|---|---|---|
| [Freight forwarder with a live 3D shipment globe](https://calvyrn.github.io/portfolio/sites/freight-globe/) | High-end 3D | Ops-room globe with ships, flights and trucks moving on real lanes; type a tracking number and the camera follows it. |

### Med spa

| Build | Tier | What it does |
|---|---|---|
| [Med spa with a treatment finder](https://calvyrn.github.io/portfolio/sites/med-spa/) | Medium | Pick a concern, see suggested treatments with time and from-prices, choose a provider, a day and time, and request a consultation. |

### Photography

| Build | Tier | What it does |
|---|---|---|
| [Photo studio hire with a light meter that follows the 360° view](https://calvyrn.github.io/portfolio/sites/photo-studio/) | High-end 3D | Walk a white cyc studio and an RGB colour studio in real 360° photos while a light meter reads the scene. Studio specs, a kit list you can add to the booking, and a timeline booking that shows existing bookings and catches clashes. |
| [Wedding photography studio](https://calvyrn.github.io/portfolio/sites/wedding-photographer/) | Simple | Editorial wedding studio site with a full-screen hero, masonry gallery with keyboard lightbox, three collections and an inquiry form. |

### Physical therapy

| Build | Tier | What it does |
|---|---|---|
| [Physical therapy clinic with a body map](https://calvyrn.github.io/portfolio/sites/physio-clinic/) | Medium | Tap an area on the animated body map to see conditions treated there, then book an evaluation with insurance or self-pay. |

### Real estate

| Build | Tier | What it does |
|---|---|---|
| [Agency site with its own property search](https://calvyrn.github.io/portfolio/sites/real-estate-search/) | Medium | Search by place, price and beds, filter chips, saved homes and a showing request dialog. Built to plug into an IDX/MLS feed. |

### Restaurant

| Build | Tier | What it does |
|---|---|---|
| [Grill house you can see by day and by night in 360°](https://calvyrn.github.io/portfolio/sites/grill-house/) | High-end 3D | Scroll through a whole day in the real dining room: lunch light crossfades into the same room after dark, then into the bar. A lunch/dinner switch in the 360° tour, depth-3D food photos, a tabbed menu and a table booking with live time slots. |
| [Taqueria with commission-free pickup ordering](https://calvyrn.github.io/portfolio/sites/restaurant-ordering/) | Medium | Sticky category tabs, add-to-order, quantity steppers, tax, live pickup time slots and a mobile order bar. |

### Retail

| Build | Tier | What it does |
|---|---|---|
| [Yarn shop where the 360° shelves are shoppable](https://calvyrn.github.io/portfolio/sites/yarn-shop/) | High-end 3D | Look around a real yarn shop in 360°; as you scroll, products pop up for the shelf you're facing. In the tour, tap a shelf to add it to your bag. Colourway pickers, a free-delivery meter, a bag drawer and Saturday workshops. |

### Salon & spa

| Build | Tier | What it does |
|---|---|---|
| [Bathhouse and yoga studio with class booking](https://calvyrn.github.io/portfolio/sites/spa-pool/) | High-end 3D | Walk down from a real yoga studio to a warm indoor pool in 360°, with the water temperature on screen. A five-step bathing ritual, a weekly class timetable with mats left, and treatments with lengths that add up into one visit. |
| [Hair studio: service, stylist, time](https://calvyrn.github.io/portfolio/sites/salon-booking/) | Medium | Four-step booking with stylist choice, studio days only, open times, details and confirmation; prices and self-service policies. |

### Security

| Build | Tier | What it does |
|---|---|---|
| [Security installer with a 3D camera coverage planner](https://calvyrn.github.io/portfolio/sites/security-viewshed/) | High-end 3D | Place cameras on a 3D property, aim them and pick lenses; every viewshed is drawn with occlusion and blind spots turn red, with a live installed price. |

### Travel

| Build | Tier | What it does |
|---|---|---|
| [Travel agency with a 3D flight globe](https://calvyrn.github.io/portfolio/sites/travel-agency/) | High-end 3D | A 3D globe flies from Denver to five destinations as you scroll, with sample itineraries and a working trip planner. |

### Veterinary

| Build | Tier | What it does |
|---|---|---|
| [Animal hospital with pet booking](https://calvyrn.github.io/portfolio/sites/vet-clinic/) | Medium | Step-by-step pet appointment booking plus an emergency checker that tells owners when to call right away. |

### Weddings

| Build | Tier | What it does |
|---|---|---|
| [Dance studio with class passes and first-dance packages](https://calvyrn.github.io/portfolio/sites/dance-studio/) | High-end 3D | Spin a full circle around a real ballroom in 360°, from the stage past the windows and balcony. Class pass builder (styles, level, size, couple pricing) and a wedding first-dance planner that schedules lessons backwards from the date. |
| [Farm wedding venue: walk the whole day in 360°](https://calvyrn.github.io/portfolio/sites/wedding-farm/) | High-end 3D | Scroll through a wedding day in real 360° photos: the glass bridal suite above the Karoo, down the aisle of a thatched chapel to its round window, then out to a vine chapel. A price builder with season, guests and extras, an availability calendar with booked Saturdays, and viewing requests. |

## Larger web applications in this repository

| Project | Stack |
|---|---|
| [Woodworking company website](woodworking-site-express) | Express 5 + EJS, logo-driven theming, filterable gallery, quote form with Nodemailer, static export ([live demo](https://calvyrn.github.io/portfolio/sites/woodworking-express/)) |
| [Woodworking company website, 360° workshop edition](woodworking-workshop-360) | Express 5 + EJS, scroll-driven real 360° workshop walk (Three.js), portfolio filter and lightbox, services with prices, quote form with photo uploads emailed by Nodemailer, static export ([live demo](https://calvyrn.github.io/portfolio/sites/woodworking-workshop-360/)) |
| [Woodworking company website, 360° showroom edition](woodworking-showroom-360) | Express 5 + EJS, scroll-driven walk through three finished rooms in real 360° (Three.js), interactive 360° tour with hotspots that open project cards, filterable portfolio with project stories, services with prices, wood-grain photos, quote form with rooms and photo uploads emailed by Nodemailer, static export ([live demo](https://calvyrn.github.io/portfolio/sites/woodworking-showroom-360/)) |
| [Woodworking company website, 3D configurator edition](woodworking-configurator-3d) | Express 5 + EJS, real-time Three.js dining table configurator (wood, edge, base, finish, size) with live price and lead time, scroll-staged exploded mortise-and-tenon, design carried into the quote form and re-priced on the server, gallery with lightbox, Nodemailer, static export ([live demo](https://calvyrn.github.io/portfolio/sites/woodworking-configurator-3d/)) |
| [Woodworking company website, bright photo-led edition](woodworking-bright-craftsman) | Express 5 + EJS, logo-driven theming, crossfading photo hero, wood species strip, before/after slider, filterable masonry portfolio with lightbox stories, services with prices, quote form with rooms and photo uploads emailed by Nodemailer, static export ([live demo](https://calvyrn.github.io/portfolio/sites/woodworking-bright-craftsman/)) |
| [Clinic booking platform](../full-stack/clinic-booking-platform) | Next.js + FastAPI + PostgreSQL, patient booking and front-desk dashboard |
| [Inventory API](../full-stack/django-inventory-api) | Django REST + MySQL, multi-warehouse stock control |
| [Orders API](../full-stack/node-orders-api) | Express + MongoDB + Firebase Auth, checkout and order management |
| [RAG knowledge assistant](../ai-engineering/rag-knowledge-assistant) | FastAPI + pgvector, AI answers from a company's own documents |

*All businesses in the gallery are fictional. 360° and stock photos are credited in each site's footer.*
