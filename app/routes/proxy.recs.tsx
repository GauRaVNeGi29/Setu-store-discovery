/**
 * Storefront address: /apps/setu-discovery/recs (Shopify app proxy → /proxy/recs).
 * Shopify signs every proxied request and adds the customer id when the buyer is logged in.
 *
 *   GET ?placement=home | product | collection | cart | search
 *       &vid=<visitor id>&sid=<visit id>     from the _setu_vid and _setu_sid cookies, when the visitor consented
 *       &product=<product id>                on a product page
 *       &collection_title=<title>            on a collection page
 *       &cart=<product ids>&exclude=<product ids>      comma-separated
 *       &sections=for_you,similar&limit=12   optional
 *
 * The answer holds product ids and handles in display order. The theme renders
 * the cards itself, so prices and availability always come from Shopify.
 *
 * Consent: the `_setu_vid` cookie exists only in a browser whose visitor accepted
 * tracking. Without `vid` the lists are the non-personal ones, even for a
 * logged-in customer whose other browsers we know.
 */
import type { LoaderFunctionArgs } from "react-router";
import db from "../db.server";
import { assertAllowedShop } from "../lib/guard.server";
import { toId } from "../lib/ingest/schema";
import { PLACEMENTS, SECTION_KEYS, type Placement, type SectionKey } from "../lib/reco/rank";
import { recommendFor } from "../lib/reco/recommend.server";
import { authenticate } from "../shopify.server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const uuid = (value: string | null) => (value && UUID_RE.test(value) ? value : null);
const id = (value: string | null) => {
  const n = toId(value ?? undefined);
  return n ? String(n) : null;
};
const ids = (value: string | null): string[] =>
  (value ?? "")
    .split(",")
    .slice(0, 60)
    .flatMap((part) => id(part.trim()) ?? []);

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.public.appProxy(request);
  const params = new URL(request.url).searchParams;
  const shop = params.get("shop") ?? "";
  assertAllowedShop(shop);

  const placement = (PLACEMENTS as readonly string[]).includes(params.get("placement") ?? "") ? (params.get("placement") as Placement) : "home";
  const sections = (params.get("sections") ?? "").split(",").filter((key): key is SectionKey => (SECTION_KEYS as readonly string[]).includes(key));
  const limit = Number(params.get("limit"));

  const visitorId = uuid(params.get("vid"));
  try {
    const answer = await recommendFor(db, {
      shop,
      placement,
      visitorId,
      sessionId: visitorId ? uuid(params.get("sid")) : null,
      // With consent in this browser, a logged-in customer's other browsers count too.
      customerId: visitorId ? toId(params.get("logged_in_customer_id") ?? undefined) : null,
      productId: id(params.get("product")),
      collectionTitle: params.get("collection_title")?.slice(0, 200) || null,
      // An empty "cart=" means an empty cart; no "cart" at all means the theme did not say.
      cartIds: params.has("cart") ? ids(params.get("cart")) : null,
      exclude: ids(params.get("exclude")),
      sections: sections.length ? sections : undefined,
      limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
    });
    return json({
      request_id: answer.requestId,
      profile_version: answer.profileVersion,
      personal_share: Math.round(answer.share * 100) / 100,
      sections: answer.sections.map((section) => ({
        key: section.key,
        title: section.title,
        items: section.items.map((item) => ({ id: item.id, handle: item.handle, source: item.source })),
      })),
    });
  } catch (e) {
    // The storefront shows its fallback lists; the page itself is never affected.
    console.error(`[discovery] recommendations failed for ${shop}:`, (e as Error).message);
    return json({ request_id: null, sections: [] }, 503);
  }
};
