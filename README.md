# Setu Store Discovery

Personalised product discovery for Setu Store: tracks each visitor's browsing
(with consent), builds an interest profile, and will show personalised product
carousels that spread exposure across sellers.

Full research and design: https://claude.ai/artifact/4qqbiXJMa5dpaAvVegbeKN

**Development store only.** This app is installed on
`seller-panel-dev.myshopify.com`. It refuses every store not listed in
`ALLOWED_SHOPS`, and the live store (`q0zr1f-0m.myshopify.com`) is not listed.

## What is built so far (phases 1 and 2)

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

Not built yet: interest scores, recommendations, the carousel.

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

## Rules

- Brand name is always "Setu Store", never "Setu" alone.
- The live store is never written to. Production rollout is a later, separately approved phase.
- Work goes on a branch with a pull request; nothing is pushed straight to `main`.
- No names, email addresses or IP addresses are stored. Search text that looks
  like an email address or phone number is discarded.
