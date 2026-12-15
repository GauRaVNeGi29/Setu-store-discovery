# Setu Store Discovery

Personalised product discovery for Setu Store: tracks each visitor's browsing
(with consent), builds an interest profile, and recommends products in a way
in rows of product cards on the storefront.

Full research and design: https://claude.ai/artifact/4qqbiXJMa5dpaAvVegbeKN

**Development store only.** This app is installed on
`seller-panel-dev.myshopify.com`. It refuses every store not listed in
`ALLOWED_SHOPS`, and the live store (`q0zr1f-0m.myshopify.com`) is not listed.

## What is built so far (phases 1 to 4)

| Part | Where | What it does |
| --- | --- | --- |
| Web pixel | `extensions/discovery-pixel` | Runs only for visitors who consented. Creates the visitor and session ids, sends Shopify's standard events and our custom events to the server |
| Bridge script | `extensions/discovery-theme` | App embed. Hands the pixel what it cannot see: filters, sorting, predictive search, variant choices, product-card clicks. Erases a visitor who withdraws consent |
| Ingest API | `app/routes/api.events.tsx`, `app/lib/ingest` | Validates, de-duplicates, drops bots, stores events |
| Privacy | `app/lib/privacy.server.ts`, `webhooks.compliance`, `proxy.visitor`, `jobs.retention` | Erasure on request, Shopify's privacy webhooks, 90-day / 12-month retention |
| Status page | `app/routes/app._index.tsx` | Inside Shopify admin: is the pixel on, are events arriving |
| Catalogue copy | `app/lib/catalogue/sync.server.ts`, `webhooks.products`, `jobs.catalogue` | Copies every product from Shopify, keeps it current through webhooks and a nightly job. Read-only towards Shopify |
| Attribute clean-up | `app/lib/catalogue/normalise.ts` | Works out category, type, material, stone and style from titles, product types, tags and Shopify's own fields. Price bands are thirds within a category |
| Catalogue page | `app/routes/app.catalogue.tsx` | Coverage of the clean-up, products by type and seller, and the products the rules could not place |
| Interest profile | `app/lib/reco/profile.ts` | Turns a visitor's events into scores per type, material, stone, style, seller, price band and search. Scores halve every 7 days; the visit in progress counts double |
| Ranking | `app/lib/reco/rank.ts`, `app/lib/reco/config.ts` | Builds the lists: for you, similar, goes with, more from this seller, sellers you like, new, popular, related to your searches. Applies the marketplace rules (see below) |
| Catalogue in memory | `app/lib/reco/catalogue.ts`, `catalogue.server.ts` | The catalogue copy and 30-day popularity, held in memory and refreshed every five minutes, so ranking needs no database query |
| Recommendations API | `app/routes/proxy.recs.tsx`, `app/lib/reco/recommend.server.ts` | `/apps/setu-discovery/recs` through Shopify's app proxy. Answers with product ids in display order |
| Recommendation log | `app/lib/reco/log.server.ts` | Records every answer and what the storefront reports as seen and clicked. Needed to measure results later |
| Visitors pages | `app/routes/app.visitors.*` | Inside Shopify admin: recent visitors, each one's interests, and what the system would recommend to them, with the reason for every product |
| Recommendation rows | `extensions/discovery-theme/blocks/recommendations.liquid`, `assets/recs.js`, `assets/recs.css`, `snippets/setu-rec-card.liquid`, `app/lib/reco/cards.server.ts` | App block "Recommendations" for the theme editor. Draws a row of product cards, filled by the API. Prices, images and availability are filled in by Shopify when the page is shown |
| First-time visitors page | `app/routes/app.first-visit.tsx`, `app/lib/reco/first-visit.server.ts` | Inside Shopify admin: the heading of the main row for visitors we know nothing about, and up to 24 products picked by hand to come first in it |
| Logged-in customers page | `app/routes/app.logged-in.tsx` | Inside Shopify admin: the heading of the main row for logged-in customers, with `{name}` for their first name |

Not built yet: production rollout (phase 5, separately approved).

### Returning visitors and logged-in customers

- **Ordered or added to the cart before** is a list of its own (`again`): what the visitor ordered, or put in the
  cart and did not take out again, latest first. Add a second Recommendations block and choose it under
  *What to show*. It hides itself for anyone with no such products. On the cart page, what is in the cart is
  left out. Every other row keeps leaving these products out.
- It only knows what happened since tracking started and within the 60 days a profile looks back; orders
  placed before that are not read (that would need Shopify's permission for order data).
- **Heading for logged-in customers**: set on the *Logged-in customers* page. `{name}` is replaced by the
  customer's first name by Shopify when the page is shown; this app never receives the name. A customer
  without a first name gets the heading without it.

### First-time visitors

A visitor with fewer than three interactions gets the row "Popular and new". On the **First-time visitors**
page the team can give that row its own heading and pick products to come first, in a chosen order.

- Picks are shown as chosen, in the team's order; the rest of the row is filled automatically (which can be
  switched off).
- A pick that is sold out or unpublished is skipped until it is back. One that is in the visitor's cart, already
  on the page, or was shown to them three times without a click is left out for that visitor.
- Visitors we know (three or more interactions) are unaffected: their row is "Recommended for you".
- A heading typed into the block in the theme editor wins over the one set here.
- Saved changes are live with the next page view on the same server; another server instance picks them up
  within five minutes.

### The recommendation rows

Add them in the theme editor: open a page template, **Add block → Apps → Recommendations**.
The "Setu Store Discovery" app embed must be on as well (it reports clicks).

- **What to show** is automatic by default: Recommended for you on the home page, Similar products on
  product pages, Popular on collections, Goes well with this in the cart. Any list can be chosen instead.
- **Lines**: 1 is one line that scrolls sideways (up to 12 products); 2 to 4 is that many lines of four
  products, with nothing to scroll (a phone shows two in a line, so twice as many lines).
- **Fallback collection** (optional): its products are shown at once and stay if the app cannot be
  reached within 4 seconds. Without one the row hides in that case. An answer that comes later is still
  shown. The page never waits for the app.
- The cards follow the theme's own product rows (Dwell): tall picture, title, price with the retail price
  as "MSRP", seller; four cards and a slice of the fifth on a desktop, arrows over the pictures. Type styles
  come from the theme's variables, so a change of font in the theme carries over.
- Dwell places app blocks in a section whose content hugs its width; `recs.css` makes the block take the
  full width there and run on to the right edge like the theme's own rows.
- The row asks for its list with `list=`, never `sections=`: Shopify reads `sections` itself on storefront
  addresses and would answer in the app's place.
- Several rows on a page never repeat a product. A row further down loads when the visitor scrolls near it.
- A visitor who has not accepted tracking gets the general lists; no visitor id is sent for them.
- Cards that were actually seen, and clicks, are reported through the pixel (so only with consent) and
  recorded against the answer in the recommendation log.

### The marketplace rules

All of these are in `app/lib/reco/config.ts` and are tested on ten scripted buyer journeys (`tests/journeys.test.ts`).

- **No limit per seller** (owner's decision, 15 Dec 2026): a list holds the best products, whoever sells them,
  even when many are from one seller. The earlier rules (at most 2 of one seller in the first 8 places and 30%
  of a list, sellers taking turns among popular and new products, a popularity discount for large catalogues)
  are still in the code behind one switch, `SELLER_SPREAD` in `app/lib/reco/config.ts`, set to `false`.
- Personal picks take `n / (n + 5)` of a list, `n` being what is known about the visitor
  (a product view is 1 point, a search 2, an add to cart 4, an order 8). The rest is popular and new products.
- At least 2 of every 10 places go to categories the visitor has not touched.
- No single type, material, stone or style fills more than 60% of a personalised list.
- Nothing that is in the cart, was bought, was taken out of the cart in the last week,
  or was shown three times in a week without a click.
- A first-time visitor gets the most popular and newest products, best first (after any products the team
  picked by hand). Equally good products change places from day to day and between visitors.
  The order changes from day to day and between visitors.
- The rules come before a full list: a list is left short rather than broken.
  Only a list that would hold fewer than four products is topped up, and it is marked.

### Trying the recommendations

Browse the dev storefront (view products, search, add to cart), then open the app's
**Visitors** page: the top row is you. To see the raw answer of the API, open
`https://seller-panel-dev.myshopify.com/apps/setu-discovery/recs?placement=home` in the same browser.

## First-time setup (once, on the owner's PC)

1. **Database.** In the existing Neon project create a database named
   `setu_store_discovery_dev`. Copy `.env.example` to `.env` and paste the
   connection string into `DATABASE_URL` (direct host, keep `connect_timeout=30`).
2. **Install.** `npm install`
3. **Shopify app.** The Dev Dashboard app "Setu Store Discovery" already exists and its
   client id is in `shopify.app.toml`. Do not run `config:link`; keep only that one toml file.
   If `git pull` refuses because of `shopify.app.toml`, run `git checkout -- shopify.app.toml` first.
4. **Run.** `npm run dev`, choose `seller-panel-dev`, press `p` to open the
   app and install it.
5. **Switch on the bridge.** In the dev store: Online Store → Themes →
   Customize → App embeds → turn on "Setu Store Discovery" → Save.
6. **Check.** Open the dev storefront, browse a few products, search, add to
   cart. The app's "Tracking status" page should list the events within seconds.

The pixel is switched on automatically when the status page is opened, and is
re-pointed at the new tunnel address each time `npm run dev` restarts. Open the
status page once after every restart.

## Commands

| Command | Use |
| --- | --- |
| `npm run dev` | Run the app against the dev store |
| `npm test` | Tests. Database tests need `TEST_DATABASE_URL` (a throwaway Postgres with migrations applied) |
| `npm run typecheck` | Type check |
| `npm run lint` | Lint |
| `npm run build` | Production build |

## Where the build departs from the proposal

- Interest scores are worked out from the stored events when they are needed, not
  kept in a table that every event updates. Same formula, same results; a change to
  the catalogue rules or to the weights applies to past behaviour at once.
- Similar products and popularity are computed from the in-memory catalogue instead
  of precomputed tables. At this catalogue size a request ranks in a few milliseconds.

## Rules

- Brand name is always "Setu Store", never "Setu" alone.
- The live store is never written to. Production rollout is a later, separately approved phase.
- Work goes on a branch with a pull request; nothing is pushed straight to `main`.
- No names, email addresses or IP addresses are stored. Search text that looks
  like an email address or phone number is discarded.
