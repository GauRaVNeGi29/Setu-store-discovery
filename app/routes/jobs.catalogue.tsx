/**
 * POST /jobs/catalogue – nightly safety net, called by a scheduled job on the
 * host with the header `x-job-secret: <JOB_SECRET>`. Re-reads the whole
 * catalogue for every allowed shop, which corrects anything a missed webhook
 * left behind and refreshes the price bands.
 *
 * Answers at once and does the work in the background: a large catalogue
 * takes minutes.
 */
import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { fullSync } from "../lib/catalogue/sync.server";
import { allowedShops } from "../lib/guard.server";
import { markCatalogueStale } from "../lib/reco/catalogue.server";
import { unauthenticated } from "../shopify.server";

function secretMatches(given: string | null): boolean {
  const expected = process.env.JOB_SECRET ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const action = async ({ request }: ActionFunctionArgs) => {
  if (!secretMatches(request.headers.get("x-job-secret"))) return new Response("Forbidden", { status: 403 });

  const shops = allowedShops();
  for (const shop of shops) {
    void (async () => {
      try {
        const { admin } = await unauthenticated.admin(shop);
        const result = await fullSync(db, admin.graphql, shop);
        markCatalogueStale(shop);
        console.log(`[discovery] catalogue sync for ${shop}: ${result.products} products, ${result.removed} removed`);
      } catch (e) {
        console.error(`[discovery] catalogue sync failed for ${shop}:`, (e as Error).message);
      }
    })();
  }
  return new Response(JSON.stringify({ ok: true, started: shops }), { status: 202, headers: { "Content-Type": "application/json" } });
};
