/**
 * Recommendations end to end against a real Postgres: events stored the way
 * the pixel sends them, the catalogue read from the tables, the API route
 * called with a request signed the way Shopify signs app proxy requests.
 */
import { createHmac } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseBatch } from "../app/lib/ingest/schema";
import { storeBatch } from "../app/lib/ingest/store.server";
import { deleteCustomer, deleteShop, deleteVisitor, purgeExpired } from "../app/lib/privacy.server";
import { forgetCatalogue, getCatalogue, loadCatalogue, markCatalogueStale } from "../app/lib/reco/catalogue.server";
import { loadIgnored } from "../app/lib/reco/log.server";
import { newVisitorPreview, recentVisitors, visitorPreview } from "../app/lib/reco/preview.server";
import { loadEvents, recommendFor } from "../app/lib/reco/recommend.server";
import VisitorPage from "../app/routes/app.visitors.$id";
import VisitorsPage from "../app/routes/app.visitors._index";
import { loader as recs } from "../app/routes/proxy.recs";
import { INDEX, ROWS, product } from "./fixtures/catalogue";

const db = new PrismaClient();
const SHOP = "seller-panel-dev.myshopify.com";
const NOW = new Date("2026-12-14T08:00:00Z");
const MINUTE = 60_000;
const DAY = 86_400_000;
const at = (ms: number) => new Date(NOW.getTime() + ms);

const PHONE = "11111111-1111-4111-8111-111111111111";
const LAPTOP = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const uuid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;

let n = 0;
type Sent = { name: string; vid?: string; sid?: string; data?: Record<string, unknown>; cust?: string; url?: string };
/** Stores events exactly as the pixel would send them, as if received at `when`. */
async function send(when: Date, ...events: Sent[]) {
  const batch = parseBatch(
    { v: 1, shop: SHOP, events: events.map((e) => ({ id: `ev-${String(++n).padStart(8, "0")}`, vid: PHONE, sid: uuid(1), url: `https://${SHOP}/`, data: {}, ...e })) },
    when,
  )!;
  expect(batch.rejected).toBe(0);
  return storeBatch(db, batch, when);
}
const gid = (title: string) => `gid://shopify/Product/${product(title).id}`;
const product_ = (title: string) => product(title).id;
const viewed = (title: string, over: Partial<Sent> = {}): Sent => ({ name: "product_viewed", data: { productId: gid(title), vendor: product(title).vendor }, ...over });
const carted = (title: string, over: Partial<Sent> = {}): Sent => ({ name: "product_added_to_cart", data: { productId: gid(title), vendor: product(title).vendor }, ...over });

/** The proposal's example visit, stored through the real ingest path, ending two hours before NOW. */
async function silverEarringsVisit(vid = PHONE, sid = uuid(1)) {
  const who = { vid, sid };
  await send(at(-130 * MINUTE), { name: "search_submitted", data: { query: "Silver Earrings", resultCount: 12 }, url: `https://${SHOP}/search?q=silver+earrings`, ...who });
  await send(at(-128 * MINUTE), viewed("Turquoise Stud Earrings", who));
  await send(at(-126 * MINUTE), viewed("Amethyst Drop Earrings", who));
  await send(at(-124 * MINUTE), viewed("925 Sterling Silver Minimalist Stud Earrings", who));
  await send(at(-122 * MINUTE), { name: "page_viewed", url: `https://${SHOP}/pages/seller-profile/art-palace`, ...who });
  await send(at(-120 * MINUTE), carted("Turquoise Stud Earrings", who));
}

async function seedCatalogue() {
  await db.product.createMany({
    data: ROWS.map((row) => ({
      shop: SHOP,
      id: BigInt(row.id),
      handle: row.handle,
      title: row.title,
      vendor: row.vendor,
      rawType: "",
      status: "ACTIVE",
      tags: [],
      published: true,
      available: row.available,
      minPrice: row.price,
      currency: "INR",
      category: row.category,
      type: row.type,
      shopifyCreatedAt: new Date(row.createdAt),
      shopifyUpdatedAt: new Date(row.createdAt),
      publishedAt: row.publishedAt ? new Date(row.publishedAt) : null,
    })),
  });
  await db.productAttribute.createMany({
    data: ROWS.flatMap((row) => [
      { shop: SHOP, productId: BigInt(row.id), dimension: "category", value: row.category, source: "title" },
      { shop: SHOP, productId: BigInt(row.id), dimension: "type", value: row.type, source: "title" },
      ...row.attrs.map((attr) => {
        const [dimension, ...value] = attr.split(":");
        return { shop: SHOP, productId: BigInt(row.id), dimension, value: value.join(":"), source: "title" };
      }),
    ]),
  });
}

async function clear() {
  await db.recRequest.deleteMany();
  await db.visitor.deleteMany();
  await db.deletionLog.deleteMany();
}

beforeAll(async () => {
  await db.product.deleteMany();
  await seedCatalogue();
});
beforeEach(async () => {
  await clear();
  forgetCatalogue();
});
afterAll(async () => {
  await clear();
  await db.product.deleteMany();
  await db.$disconnect();
});

describe("the catalogue in memory", () => {
  it("is read from the catalogue copy with every cleaned attribute", async () => {
    const index = await loadCatalogue(db, SHOP, NOW);
    expect(index.products).toHaveLength(ROWS.length);
    for (const title of ["Turquoise Stud Earrings", "Mandala Cork Soy Wax Candle", "Gold Star Nose Stud", "Canvas Zip Pouch"]) {
      const expected = product(title);
      const { tokens, ...read } = index.byId.get(expected.id)!;
      expect({ ...read, materials: [...read.materials].sort(), styles: [...read.styles].sort() }).toEqual({
        ...read,
        handle: expected.handle,
        vendor: expected.vendor,
        category: expected.category,
        type: expected.type,
        band: expected.band,
        price: expected.price,
        since: expected.since,
        stones: expected.stones,
        materials: [...expected.materials].sort(),
        styles: [...expected.styles].sort(),
      });
      expect([...tokens].sort()).toEqual([...expected.tokens].sort());
    }
    expect(index.sellerSize.get("Art Palace")).toBe(44);
    expect(index.sellerBySlug.get("pyramid-and-precious")).toBe("Pyramid and Precious");
  });

  it("counts people, not page loads, and never bots, for popularity", async () => {
    const ring = "Turquoise Ring";
    // Three people view the ring; one of them five times and adds it to the cart.
    for (let i = 0; i < 5; i++) await send(at(-(60 - i) * MINUTE), viewed(ring, { vid: uuid(101), sid: uuid(201) }));
    await send(at(-50 * MINUTE), carted(ring, { vid: uuid(101), sid: uuid(201) }));
    await send(at(-40 * MINUTE), viewed(ring, { vid: uuid(102), sid: uuid(202) }));
    await send(at(-30 * MINUTE), viewed(ring, { vid: uuid(103), sid: uuid(203) }));
    // A crawler views it as well, and someone viewed another product 40 days ago.
    await send(at(-20 * MINUTE), viewed(ring, { vid: uuid(104), sid: uuid(204) }));
    await db.visitor.update({ where: { shop_id: { shop: SHOP, id: uuid(104) } }, data: { isBot: true, botReason: "test" } });
    await send(at(-40 * DAY), viewed("Bubble Candle", { vid: uuid(105), sid: uuid(205) }));

    const index = await loadCatalogue(db, SHOP, NOW);
    expect(index.byId.get(product(ring).id)).toMatchObject({ views: 3 + 3 * 1, popularity: 1 });
    expect(index.byId.get(product("Bubble Candle").id)).toMatchObject({ views: 0, popularity: 0 }); // older than 30 days
  });

  it("is kept between requests, and refreshed behind the scenes after a product changes", async () => {
    const first = await getCatalogue(db, SHOP, NOW);
    expect(await getCatalogue(db, SHOP, NOW)).toBe(first); // no second read

    const id = BigInt(product("Bubble Candle").id);
    await db.product.update({ where: { shop_id: { shop: SHOP, id } }, data: { available: false } });
    markCatalogueStale(SHOP);
    expect(await getCatalogue(db, SHOP, NOW)).toBe(first); // answered at once from the copy in hand …
    await expect.poll(async () => (await getCatalogue(db, SHOP, NOW)).byId.get(String(id))?.available).toBe(false); // … and current a moment later

    await db.product.update({ where: { shop_id: { shop: SHOP, id } }, data: { available: true } });
  });
});

describe("a visitor's events", () => {
  it("are read newest first, with the customer's other browsers, without bots or old events", async () => {
    await send(at(-70 * DAY), viewed("Bubble Candle")); // too old to matter
    await send(at(-3 * DAY), viewed("Turquoise Ring", { cust: "777" }));
    await send(at(-2 * DAY), viewed("Bubble Candle", { vid: LAPTOP, sid: uuid(2), cust: "777" }));
    await send(at(-DAY), viewed("Organic Cotton Canvas Tote Bag", { vid: OTHER, sid: uuid(3) })); // someone else

    const mine = await loadEvents(db, SHOP, { visitorId: PHONE }, NOW);
    expect(mine.map((e) => [e.name, e.productId])).toEqual([
      ["product_viewed", product("Bubble Candle").id],
      ["product_viewed", product("Turquoise Ring").id],
    ]);
    expect(mine[0]).toMatchObject({ at: NOW.getTime() - 2 * DAY, sessionId: uuid(2), seller: "Ashnur", payload: { productId: gid("Bubble Candle") } });
    expect(await loadEvents(db, SHOP, { customerId: 777n }, NOW)).toHaveLength(2); // found by the customer id alone
    expect(await loadEvents(db, SHOP, { visitorId: OTHER }, NOW)).toHaveLength(1);
    expect(await loadEvents(db, SHOP, {}, NOW)).toEqual([]);
    expect(await loadEvents(db, "another-shop.myshopify.com", { visitorId: PHONE }, NOW)).toEqual([]);

    await db.visitor.update({ where: { shop_id: { shop: SHOP, id: OTHER } }, data: { isBot: true } });
    expect(await loadEvents(db, SHOP, { visitorId: OTHER }, NOW)).toEqual([]);
  });
});

describe("recommendFor", () => {
  it("turns the stored visit into the proposal's profile and a personalised home page", async () => {
    await silverEarringsVisit();
    const answer = await recommendFor(db, { shop: SHOP, placement: "home", visitorId: PHONE, sessionId: uuid(9), log: "off", now: NOW });

    expect(answer.profile.scores.type.get("Earrings")).toBeCloseTo(9 * 0.988, 1); // two hours on
    expect(answer.profile.scores.seller.get("Art Palace")).toBeCloseTo(7 * 0.988, 1);
    expect(answer.profile.searches).toEqual(["silver earrings"]);
    expect(answer.share).toBeCloseTo(0.66, 2);
    expect(answer.sections.map((s) => s.key)).toEqual(["for_you", "similar", "sellers", "new"]);
    expect(answer.sections[0].title).toBe("Recommended for you");
    expect(answer.sections[0].items[0]).toMatchObject({ type: "Earrings", vendor: "Art Palace", source: "personal" });
    expect(answer.sections.flatMap((s) => s.items.map((i) => i.id))).not.toContain(product("Turquoise Stud Earrings").id); // in the cart
    expect(answer.requestId).toBeNull();
    expect(await db.recRequest.count()).toBe(0);
  });

  it("answers someone unknown, or someone who did not consent, with the non-personal lists", async () => {
    const answer = await recommendFor(db, { shop: SHOP, placement: "home", log: "await", now: NOW });
    expect(answer.share).toBe(0);
    expect(answer.sections[0]).toMatchObject({ key: "for_you", title: "Popular and new" });
    expect(answer.sections[0].items).toHaveLength(12);
    expect(await db.recRequest.findUniqueOrThrow({ where: { id: answer.requestId! } })).toMatchObject({ visitorId: null, placement: "home", personalShare: 0 });

    const unknown = await recommendFor(db, { shop: SHOP, placement: "home", visitorId: OTHER, log: "off", now: NOW });
    expect(unknown.share).toBe(0);
  });

  it("gives a logged-in customer one profile across their browsers", async () => {
    await send(at(-60 * MINUTE), viewed("Turquoise Ring", { cust: "777" }), viewed("Moonstone Ring", { cust: "777" }));
    await send(at(-30 * MINUTE), viewed("Bubble Candle", { vid: LAPTOP, sid: uuid(2), cust: "777" }));
    const onLaptop = await recommendFor(db, { shop: SHOP, placement: "home", visitorId: LAPTOP, log: "off", now: NOW });
    expect([...onLaptop.profile.scores.type.keys()].sort()).toEqual(["Candles", "Rings"]);
    // A browser that has never been seen, but is logged in as the same customer.
    const fresh = await recommendFor(db, { shop: SHOP, placement: "home", visitorId: OTHER, customerId: 777n, log: "off", now: NOW });
    expect(fresh.profile.viewed).toHaveLength(3);
  });

  it("ignores a visitor marked as a bot", async () => {
    await silverEarringsVisit();
    await db.visitor.update({ where: { shop_id: { shop: SHOP, id: PHONE } }, data: { isBot: true } });
    expect((await recommendFor(db, { shop: SHOP, placement: "home", visitorId: PHONE, log: "off", now: NOW })).share).toBe(0);
  });
});

describe("the recommendation log", () => {
  it("records every answer with its products, in order", async () => {
    await silverEarringsVisit();
    const answer = await recommendFor(db, { shop: SHOP, placement: "product", visitorId: PHONE, sessionId: uuid(9), productId: product("Turquoise Ring").id, log: "await", now: NOW });

    const request = await db.recRequest.findUniqueOrThrow({ where: { id: answer.requestId! }, include: { items: { orderBy: [{ section: "asc" }, { position: "asc" }] } } });
    expect(request).toMatchObject({ shop: SHOP, visitorId: PHONE, sessionId: uuid(9), placement: "product", contextProductId: BigInt(product("Turquoise Ring").id), algorithm: "v1", createdAt: NOW });
    expect(request.personalShare).toBeCloseTo(0.66, 2);
    expect(request.items).toHaveLength(answer.sections.reduce((sum, s) => sum + s.items.length, 0));
    const similar = answer.sections.find((s) => s.key === "similar")!;
    expect(request.items.filter((i) => i.section === "similar").map((i) => String(i.productId))).toEqual(similar.items.map((i) => i.id));
    expect(request.items.every((i) => i.impressedAt === null && i.clickedAt === null)).toBe(true);
  });

  it("notes what the storefront reports as seen and clicked, once, and only for the visitor who was shown it", async () => {
    const answer = await recommendFor(db, { shop: SHOP, placement: "home", visitorId: PHONE, log: "await", now: NOW, sections: ["for_you"] });
    const [first, second, third] = answer.sections[0].items;
    const report = (name: string, data: Record<string, unknown>, vid = PHONE) => send(at(MINUTE), { name, vid, sid: vid === PHONE ? uuid(1) : uuid(3), data: { requestId: answer.requestId, ...data } });
    const item = (id: string) => db.recItem.findFirstOrThrow({ where: { requestId: answer.requestId!, productId: BigInt(id) } });

    await report("setu:rec_impression", { productIds: [first.id, second.id] });
    expect((await item(first.id)).impressedAt).toEqual(at(MINUTE));
    expect((await item(second.id)).impressedAt).toEqual(at(MINUTE));
    expect((await item(third.id)).impressedAt).toBeNull();

    await report("setu:rec_clicked", { productId: third.id, position: 3 }); // a click implies it was seen
    expect(await item(third.id)).toMatchObject({ impressedAt: at(MINUTE), clickedAt: at(MINUTE) });

    // Someone else cannot report on this visitor's answer, and a made-up answer id changes nothing.
    await report("setu:rec_clicked", { productId: first.id }, OTHER);
    expect((await item(first.id)).clickedAt).toBeNull();
    await send(at(MINUTE), { name: "setu:rec_clicked", data: { requestId: uuid(999), productId: first.id } });
    await send(at(MINUTE), { name: "setu:rec_clicked", data: { requestId: "not-an-id", productId: first.id } });
    expect((await item(first.id)).clickedAt).toBeNull();
    expect(await db.event.count({ where: { name: { startsWith: "setu:rec_" } } })).toBe(5); // the events themselves are all kept
  });

  it("leaves out a product shown three times in a week without a click", async () => {
    const ask = (now: Date) => recommendFor(db, { shop: SHOP, placement: "home", visitorId: PHONE, log: "await", now, sections: ["for_you"] });
    // The same list three days running would rotate, so three answers on the same day: the same product leads each time.
    let lead = "";
    for (let i = 0; i < 3; i++) {
      const answer = await ask(at(i * MINUTE));
      lead = answer.sections[0].items[0].id;
      await send(at(i * MINUTE + 1000), { name: "setu:rec_impression", data: { requestId: answer.requestId, productIds: [lead, answer.sections[0].items[1].id].slice(0, i === 2 ? 1 : 2) } });
    }
    expect(await loadIgnored(db, SHOP, PHONE, at(10 * MINUTE))).toEqual([lead]); // the second product was seen only twice
    const fourth = await ask(at(10 * MINUTE));
    expect(fourth.sections[0].items.map((i) => i.id)).not.toContain(lead);
    expect(fourth.sections[0].items).toHaveLength(12);

    // Eight days later it may be shown again; and a click at any point would have kept it in.
    expect(await loadIgnored(db, SHOP, PHONE, at(8 * DAY))).toEqual([]);
    await send(at(11 * MINUTE), { name: "setu:rec_clicked", data: { requestId: fourth.requestId, productId: fourth.sections[0].items[0].id } });
    await db.recItem.updateMany({ where: { productId: BigInt(lead), request: { visitorId: PHONE } }, data: { clickedAt: at(0) } });
    expect(await loadIgnored(db, SHOP, PHONE, at(12 * MINUTE))).toEqual([]);
  });

  it("is erased with the visitor, the customer or the shop, and after 90 days", async () => {
    const ask = (visitorId: string | null, now = NOW) => recommendFor(db, { shop: SHOP, placement: "home", visitorId, log: "await", now, sections: ["for_you"] });
    await send(at(-MINUTE), viewed("Turquoise Ring"), viewed("Bubble Candle", { vid: LAPTOP, sid: uuid(2), cust: "777" }));
    await ask(PHONE);
    await ask(LAPTOP);
    await ask(null);
    await ask(null, at(-100 * DAY));
    expect(await db.recRequest.count()).toBe(4);
    expect(await db.recItem.count()).toBe(48);

    await deleteVisitor(db, SHOP, PHONE, "consent_withdrawn");
    expect(await db.recRequest.count({ where: { visitorId: PHONE } })).toBe(0);
    expect(await db.recItem.count()).toBe(36); // the items went with their answer

    await deleteCustomer(db, SHOP, 777n, "customers/redact");
    expect(await db.recRequest.count({ where: { visitorId: LAPTOP } })).toBe(0);

    await purgeExpired(db, NOW);
    expect((await db.recRequest.findMany()).map((r) => r.createdAt)).toEqual([NOW]); // the 100-day-old answer is gone

    await deleteShop(db, SHOP, "shop/redact");
    expect(await db.recRequest.count()).toBe(0);
    await seedCatalogue(); // the shop's catalogue copy went too: put it back for the tests that follow
  });
});

describe("the team's preview", () => {
  it("lists recent visitors and shows one visitor's interests, lists and latest activity", async () => {
    await silverEarringsVisit();
    await send(at(-5 * MINUTE), viewed("Bubble Candle", { vid: LAPTOP, sid: uuid(2), cust: "777" }));

    const visitors = await recentVisitors(db, SHOP);
    expect(visitors.map((v) => [v.id, v.events, v.loggedIn])).toEqual([
      [LAPTOP, 1, true],
      [PHONE, 6, false],
    ]);

    const preview = (await visitorPreview(db, SHOP, PHONE))!;
    expect(preview.knowledge).toMatchObject({ positives: 6, eventsRead: 6 });
    expect(preview.knowledge.personalShare).toBeGreaterThan(60);
    expect(preview.interests.find((row) => row.dimension === "type")!.values[0].value).toBe("Earrings");
    expect(preview.interests.find((row) => row.dimension === "keyword")!.values[0].value).toBe("silver earrings");
    expect(preview.facts.cart).toEqual([product("Turquoise Stud Earrings").title]);
    expect(preview.home.map((s) => s.key)).toEqual(["for_you", "similar", "sellers", "new"]);
    expect(preview.home[0].spread).toMatchObject({ mostInFirstSlots: 2, most: 3, limit: 3 });
    expect(preview.product!.title).toBe(product("925 Sterling Silver Minimalist Stud Earrings").title); // the product viewed last
    expect(preview.product!.sections[0].key).toBe("similar");
    expect(preview.activity[0]).toMatchObject({ what: "Added to cart", detail: product("Turquoise Stud Earrings").title });
    expect(preview.activity.map((a) => a.what)).toContain("Searched");
    expect(() => JSON.stringify(preview)).not.toThrow(); // plain data for the page
    expect(await db.recRequest.count()).toBe(0); // looking does not write anything

    expect(await visitorPreview(db, SHOP, OTHER)).toBeNull();
    expect((await newVisitorPreview(db, SHOP))[0]).toMatchObject({ key: "for_you", title: "Popular and new" });
  });
});

describe("the Visitors pages", () => {
  /** Renders a page the way the server does, with `data` as what its loader returned. */
  function render(Page: ComponentType, data: unknown): string {
    const Stub = createRoutesStub([{ id: "page", path: "/", Component: Page, loader: () => data }]);
    return renderToString(createElement(Stub, { initialEntries: ["/"], hydrationData: { loaderData: { page: data } } }));
  }
  const text = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'");

  it("show the list of visitors and what a first-time visitor would get", async () => {
    await silverEarringsVisit();
    const html = text(render(VisitorsPage, { shop: SHOP, visitors: await recentVisitors(db, SHOP), preview: await newVisitorPreview(db, SHOP) }));
    expect(html).toContain("Recent visitors");
    expect(html).toContain(`href="/app/visitors/${PHONE}"`);
    expect(html).toContain("Popular and new");
    expect(html).toContain(`href="https://${SHOP}/products/p-`);
    expect(html).toContain("in the first 8 places: 1 (limit 2)");
    expect((html.match(/<tr/g) ?? []).length).toBeGreaterThanOrEqual(15); // the visitor, twelve products, two header rows

    expect(text(render(VisitorsPage, { shop: SHOP, visitors: [], preview: [] }))).toContain("No visitors yet.");
  });

  it("show one visitor's interests, both sets of lists and their activity", async () => {
    await silverEarringsVisit();
    const html = text(render(VisitorPage, { shop: SHOP, ...(await visitorPreview(db, SHOP, PHONE))! }));
    for (const expected of [
      "6 events",
      "of a list is chosen for them",
      "Earrings (8.",
      "Searched for: silver earrings",
      "In the cart (never recommended): Turquoise Stud Earrings 925 Sterling Silver for Women",
      "Recommended for you",
      "Based on your recent browsing",
      "More from sellers you like",
      "This list is about these sellers",
      `What they would see on the page of "925 Sterling Silver Minimalist Stud Earrings"`,
      "Similar products",
      "Added to cart",
      "Their interests",
      "Exploration",
    ]) {
      expect(html, expected).toContain(expected);
    }
    expect(html).not.toContain("undefined");
    expect(html).not.toContain("NaN");

    // A visitor about whom nothing is known yet.
    await send(at(-MINUTE), { name: "page_viewed", vid: OTHER, sid: uuid(3) });
    const blank = text(render(VisitorPage, { shop: SHOP, ...(await visitorPreview(db, SHOP, OTHER))! }));
    expect(blank).toContain("Nothing yet.");
    expect(blank).toContain("Popular and new");
    expect(blank).not.toContain("What they would see on the page of");
  });
});

describe("GET /apps/setu-discovery/recs", () => {
  /** A request as Shopify's app proxy forwards it: its own parameters added, then signed with the app's secret. */
  function proxied(params: Record<string, string>, options: { secret?: string; shop?: string } = {}) {
    const all: Record<string, string> = {
      ...params,
      shop: options.shop ?? SHOP,
      path_prefix: "/apps/setu-discovery",
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const message = Object.entries(all)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join("");
    const signature = createHmac("sha256", options.secret ?? "test-secret").update(message).digest("hex");
    return new Request(`https://discovery.test/proxy/recs?${new URLSearchParams({ ...all, signature })}`);
  }
  const call = async (request: Request) => {
    try {
      return await recs({ request, params: {}, context: {} } as Parameters<typeof recs>[0]);
    } catch (thrown) {
      if (thrown instanceof Response) return thrown;
      throw thrown;
    }
  };

  it("answers a signed request with product ids in order, and logs it", async () => {
    await silverEarringsVisit();
    const response = await call(proxied({ placement: "home", vid: PHONE, sid: uuid(9) }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();

    expect(body.personal_share).toBeGreaterThan(0.6);
    expect(body.profile_version).toMatch(/^6\./);
    expect(body.sections.map((s: { key: string }) => s.key)).toEqual(["for_you", "similar", "sellers", "new"]);
    expect(Object.keys(body.sections[0].items[0]).sort()).toEqual(["handle", "id", "source"]); // nothing else leaves the server
    expect(body.sections[0].items).toHaveLength(12);
    await expect.poll(() => db.recRequest.count({ where: { id: body.request_id, visitorId: PHONE, placement: "home" } })).toBe(1); // written after answering
    await expect.poll(() => db.recItem.count({ where: { requestId: body.request_id } })).toBeGreaterThan(20);
  });

  it("reads the page it is asked for: product, cart contents, products to leave out, size", async () => {
    const ring = product("Turquoise Ring");
    const onProduct = await (await call(proxied({ placement: "product", product: `gid://shopify/Product/${ring.id}`, limit: "4" }))).json();
    expect(onProduct.sections.map((s: { key: string }) => s.key)).toEqual(["similar", "complementary", "more_from_seller"]);
    expect(onProduct.sections.every((s: { items: unknown[] }) => s.items.length <= 4)).toBe(true);

    const candle = product("Bubble Candle").id;
    const first = (await (await call(proxied({ placement: "collection", collection_title: "Candles" }))).json()).sections[0];
    expect(first).toMatchObject({ key: "popular", title: "Popular in Candles" });
    const without = (await (await call(proxied({ placement: "collection", collection_title: "Candles", exclude: `${candle},junk` }))).json()).sections[0];
    expect(without.items.map((i: { id: string }) => i.id)).not.toContain(candle);

    const cart = await (await call(proxied({ placement: "cart", cart: candle }))).json();
    expect(cart.sections[0]).toMatchObject({ key: "complementary", title: "Goes well with your cart" });

    const chosen = await (await call(proxied({ placement: "nonsense", sections: "new,bogus", vid: "not-a-uuid", limit: "abc" }))).json();
    expect(chosen.sections.map((s: { key: string }) => s.key)).toEqual(["new"]); // unknown values are ignored, not errors
    await expect.poll(() => db.recRequest.count()).toBe(5);
  });

  it("answers the storefront rows with Liquid for Shopify to fill in: one list, handles only", async () => {
    await silverEarringsVisit();
    const response = await call(proxied({ render: "cards", placement: "home", list: "for_you", vid: PHONE, sid: uuid(9), limit: "8" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/liquid");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.text();
    expect(body.startsWith("{% layout none %}")).toBe(true); // a fragment, not a whole store page
    expect(body).toContain(`data-section="for_you" data-title="Recommended for you"`);
    expect(body.match(/all_products\['p-\d+'\]/g)).toHaveLength(8);
    expect(body).not.toContain("Sterling Silver"); // no titles, no prices: Shopify supplies them

    const requestId = /data-request-id="([0-9a-f-]{36})"/.exec(body)![1];
    await expect.poll(() => db.recItem.count({ where: { requestId, section: "for_you" } })).toBe(8);
    expect(await db.recItem.count({ where: { requestId } })).toBe(8); // only the list that was asked for

    // Without saying which list: the first one for that page. Never more products than Liquid can look up.
    const product = await (await call(proxied({ render: "cards", placement: "product", product: product_("Turquoise Ring"), limit: "500" }))).text();
    expect(product).toContain(`data-section="similar"`);
    expect(product.match(/all_products\[/g)!.length).toBeLessThanOrEqual(20);
    // Nothing to show: an empty answer the script understands, and nothing logged for it.
    const nothing = await (await call(proxied({ render: "cards", placement: "cart", list: "complementary", cart: "" }))).text();
    // A list that does not exist is not an error: the page's own list is used.
    expect(await (await call(proxied({ render: "cards", placement: "home", list: "nonsense" }))).text()).toContain(`data-section="for_you"`);
    expect(nothing).toContain("data-setu-rec-result data-empty");
    await expect.poll(() => db.recRequest.count()).toBe(3);
  });

  it("uses the customer id Shopify adds for a logged-in buyer, but only in a browser that accepted tracking", async () => {
    await send(at(-60 * MINUTE), viewed("Turquoise Ring", { cust: "777" }), carted("Turquoise Ring", { cust: "777" }));
    // A new browser of the same customer, with consent: it knows them at once.
    const consented = await (await call(proxied({ placement: "home", vid: OTHER, logged_in_customer_id: "777" }))).json();
    expect(consented.personal_share).toBeGreaterThan(0.4);
    // The same customer in a browser without consent (no visitor id): nothing personal, and no id in the log.
    const without = await (await call(proxied({ placement: "home", sid: uuid(5), logged_in_customer_id: "777" }))).json();
    expect(without.personal_share).toBe(0);
    await expect.poll(() => db.recRequest.count()).toBe(2); // let the log entries land before the next test starts
    expect(await db.recRequest.findUniqueOrThrow({ where: { id: without.request_id } })).toMatchObject({ visitorId: null, sessionId: null });
  });

  it("refuses a request that Shopify did not sign, and a shop that is not allowed", async () => {
    expect((await call(proxied({ placement: "home" }, { secret: "someone-elses-secret" }))).status).toBe(400);
    expect((await call(new Request(`https://discovery.test/proxy/recs?shop=${SHOP}&placement=home`))).status).toBe(400);
    const tampered = proxied({ placement: "home", vid: PHONE });
    expect((await call(new Request(tampered.url.replace(PHONE, LAPTOP)))).status).toBe(400);
    expect((await call(proxied({ placement: "home" }, { shop: "q0zr1f-0m.myshopify.com" }))).status).toBe(403); // the live store
    expect(await db.recRequest.count()).toBe(0);
  });
});

describe("sanity", () => {
  it("the fixture and the database hold the same catalogue", async () => {
    const index = await loadCatalogue(db, SHOP, NOW);
    expect(index.available.map((p) => p.id).sort()).toEqual(INDEX.available.map((p) => p.id).sort());
  });
});
