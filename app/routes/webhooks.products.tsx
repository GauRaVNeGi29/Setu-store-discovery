/**
 * products/create, products/update, products/delete.
 *
 * The payload is used only for the product id. A changed product is re-read
 * from Shopify, so our copy always reflects Shopify's current state, and a
 * delivery that arrives twice cannot act twice.
 */
import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { firstDelivery, removeProduct, syncOne } from "../lib/catalogue/sync.server";
import { isAllowedShop } from "../lib/guard.server";
import { toId } from "../lib/ingest/schema";
import { markCatalogueStale } from "../lib/reco/catalogue.server";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload, admin, webhookId } = await authenticate.webhook(request);
  if (!isAllowedShop(shop)) return new Response();

  const productId = toId((payload as { id?: unknown } | null)?.id);
  if (!productId) return new Response();
  if (webhookId && !(await firstDelivery(db, webhookId, shop, String(topic)))) return new Response();

  const kind = String(topic).toLowerCase().replace(/_/g, "/"); // PRODUCTS_DELETE → products/delete
  if (kind === "products/delete") {
    await removeProduct(db, shop, productId);
  } else if (admin) {
    await syncOne(db, admin.graphql, shop, productId);
  }
  markCatalogueStale(shop); // recommendations pick the change up on their next request
  return new Response();
};
