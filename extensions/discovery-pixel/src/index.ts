/**
 * Setu Store Discovery – web pixel.
 *
 * The only part of the system that sends visitor behaviour anywhere. Shopify
 * loads it in a sandbox, and only for visitors whose consent allows analytics
 * and preferences (see shopify.extension.toml). No consent: this code never
 * runs, no id is created, nothing is sent.
 *
 * It listens to Shopify's standard events and to the custom `setu:*` events
 * published by the bridge script, and posts each one to the app's server.
 */
import { register } from "@shopify/web-pixels-extension";
import { SESSION_COOKIE, SESSION_IDLE_MS, VISITOR_COOKIE, sessionCookie, uuid, validUuid, visitorCookie } from "./ids";
import { CUSTOM_PREFIX, STANDARD_EVENTS, mapCustom, mapStandard, type Payload } from "./map";

type AnyEvent = {
  id?: string;
  name?: string;
  timestamp?: string;
  clientId?: string;
  data?: unknown;
  customData?: unknown;
  context?: { document?: { location?: { href?: string }; referrer?: string } };
};

register(({ analytics, browser, init, settings }) => {
  const base = String((settings as { ingestUrl?: string }).ingestUrl ?? "").replace(/\/+$/, "");
  const shop = (init.data?.shop as { myshopifyDomain?: string } | undefined)?.myshopifyDomain;
  if (!/^https:\/\//.test(base) || !shop) return;

  let visitorId: string | null = null;
  let sessionId: string | null = null;
  let lastTouch = 0;

  async function read(get: () => Promise<unknown>): Promise<string | null> {
    try {
      return validUuid(await get());
    } catch {
      return null;
    }
  }

  async function identity(now: number): Promise<{ vid: string; sid: string }> {
    if (!visitorId) {
      visitorId =
        (await read(() => browser.cookie.get(VISITOR_COOKIE))) ??
        (await read(() => browser.localStorage.getItem(VISITOR_COOKIE))) ??
        uuid();
    }
    if (!sessionId) {
      // The session cookie expires by itself after 30 idle minutes.
      sessionId = (await read(() => browser.cookie.get(SESSION_COOKIE))) ?? uuid();
    } else if (now - lastTouch > SESSION_IDLE_MS) {
      sessionId = uuid();
    }
    lastTouch = now;

    // Refresh both on every event: rolling expiry.
    try {
      await browser.cookie.set(visitorCookie(visitorId));
      await browser.cookie.set(sessionCookie(sessionId));
      await browser.localStorage.setItem(VISITOR_COOKIE, visitorId);
    } catch {
      // Storage blocked: the ids still work for this page.
    }
    return { vid: visitorId, sid: sessionId };
  }

  async function send(event: AnyEvent, name: string, data: Payload): Promise<void> {
    const href = event.context?.document?.location?.href;
    if (!event.id || !href) return;
    const { vid, sid } = await identity(Date.now());
    const body = JSON.stringify({
      v: 1,
      shop,
      events: [
        {
          id: event.id,
          name,
          ts: event.timestamp,
          vid,
          sid,
          cid: event.clientId,
          cust: init.data?.customer?.id ?? undefined,
          url: href,
          ref: event.context?.document?.referrer || undefined,
          data,
        },
      ],
    });
    // text/plain keeps this a "simple" request: no CORS preflight round trip.
    await fetch(`${base}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body,
      keepalive: true,
    });
  }

  // One at a time, in order, so the first two events cannot create two visitor ids.
  let queue: Promise<void> = Promise.resolve();
  const enqueue = (event: AnyEvent, name: string, data: Payload) => {
    queue = queue.then(() => send(event, name, data)).catch(() => undefined);
  };

  for (const name of STANDARD_EVENTS) {
    analytics.subscribe(name, (event) => {
      const e = event as AnyEvent;
      enqueue(e, name, mapStandard(name, e.data as Record<string, unknown>));
    });
  }

  analytics.subscribe("all_custom_events", (event) => {
    const e = event as AnyEvent;
    if (!e.name?.startsWith(CUSTOM_PREFIX)) return;
    enqueue(e, e.name, mapCustom(e.customData));
  });
});
