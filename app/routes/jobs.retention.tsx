/**
 * POST /jobs/retention – daily clean-up, called by a scheduled job on the host
 * with the header `x-job-secret: <JOB_SECRET>`. Removes events older than
 * 90 days and visitors not seen for 12 months.
 */
import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { purgeExpired } from "../lib/privacy.server";

function secretMatches(given: string | null): boolean {
  const expected = process.env.JOB_SECRET ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const action = async ({ request }: ActionFunctionArgs) => {
  if (!secretMatches(request.headers.get("x-job-secret"))) return new Response("Forbidden", { status: 403 });
  const result = await purgeExpired(db);
  return new Response(JSON.stringify({ ok: true, ...result }), { headers: { "Content-Type": "application/json" } });
};
