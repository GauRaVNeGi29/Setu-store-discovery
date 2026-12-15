/**
 * What the team sets by hand for visitors we know too little about: the
 * heading of their main row and the products shown first in it (the
 * First-time visitors page of the app).
 *
 * Read on every recommendation request, so it is kept in memory for five
 * minutes per shop. Saving replaces the copy in memory at once.
 */
import type { PrismaClient } from "@prisma/client";
import { toId } from "../ingest/schema";
import { MAX_FIRST_VISIT_PICKS, MAX_HEADING_LENGTH } from "./config";
import type { FirstVisit } from "./rank";

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { value: FirstVisit | null; loadedAt: number }>();

export async function getFirstVisit(db: PrismaClient, shop: string): Promise<FirstVisit | null> {
  const entry = cache.get(shop);
  if (entry && Date.now() - entry.loadedAt < TTL_MS) return entry.value;
  const row = await db.firstVisitList.findUnique({ where: { shop } });
  const value = row ? { heading: row.heading, productIds: row.productIds.map(String), fill: row.fill } : null;
  cache.set(shop, { value, loadedAt: Date.now() });
  return value;
}

export function forgetFirstVisit(shop?: string): void {
  if (shop) cache.delete(shop);
  else cache.clear();
}

export type SaveResult = { ok: true; saved: FirstVisit } | { ok: false; error: string };

/** Checks and stores what the page sent. Product ids may be plain numbers or Shopify's "gid://shopify/Product/1". */
export async function saveFirstVisit(db: PrismaClient, shop: string, input: unknown): Promise<SaveResult> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Nothing to save." };
  const { heading, productIds, fill } = input as Record<string, unknown>;

  // Shown to shoppers as plain text: one line, no control characters.
  const text = typeof heading === "string" ? heading.replace(/\p{Cc}+/gu, " ").replace(/\s+/g, " ").trim() : "";
  if (text.length > MAX_HEADING_LENGTH) return { ok: false, error: `The heading can be at most ${MAX_HEADING_LENGTH} characters.` };

  if (productIds !== undefined && !Array.isArray(productIds)) return { ok: false, error: "The list of products could not be read." };
  const ids: bigint[] = [];
  for (const raw of (productIds as unknown[] | undefined) ?? []) {
    const id = toId(raw);
    if (!id) return { ok: false, error: "One of the products could not be read. Remove it and add it again." };
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > MAX_FIRST_VISIT_PICKS) return { ok: false, error: `At most ${MAX_FIRST_VISIT_PICKS} products can be picked.` };

  const data = { heading: text || null, productIds: ids, fill: fill !== false };
  await db.firstVisitList.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  const saved = { heading: data.heading, productIds: ids.map(String), fill: data.fill };
  cache.set(shop, { value: saved, loadedAt: Date.now() });
  return { ok: true, saved };
}
