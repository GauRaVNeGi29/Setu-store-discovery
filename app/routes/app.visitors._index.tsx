import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useRevalidator } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { RecoSections } from "../components/RecoSections";
import db from "../db.server";
import { assertAllowedShop } from "../lib/guard.server";
import { newVisitorPreview, recentVisitors } from "../lib/reco/preview.server";
import { authenticate } from "../shopify.server";

/**
 * Phase 3 page: who has been browsing, and what the engine would recommend.
 * A preview for the team only. Nothing on this page is shown to buyers yet.
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  assertAllowedShop(session.shop);
  const [visitors, preview] = await Promise.all([recentVisitors(db, session.shop), newVisitorPreview(db, session.shop)]);
  return { shop: session.shop, visitors, preview };
};

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const cell = { padding: 6, borderBottom: "1px solid #eee", textAlign: "left" } as const;

export default function Visitors() {
  const { shop, visitors, preview } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();

  return (
    <s-page heading="Visitors">
      <s-section heading="Recent visitors">
        <s-paragraph>
          Each row is one browser that accepted tracking. Browse the store, come back and press Refresh: the top row is
          you. Open it to see the interests the system has picked up and what it would recommend.
        </s-paragraph>
        <s-button onClick={() => revalidator.revalidate()} {...(revalidator.state === "loading" ? { loading: true } : {})}>
          Refresh
        </s-button>
        {visitors.length === 0 ? (
          <s-paragraph>No visitors yet.</s-paragraph>
        ) : (
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>Last seen</th>
                <th style={cell}>First seen</th>
                <th style={cell}>Events</th>
                <th style={cell}>Notes</th>
                <th style={cell}></th>
              </tr>
            </thead>
            <tbody>
              {visitors.map((visitor) => (
                <tr key={visitor.id}>
                  <td style={cell}>{when(visitor.lastSeenAt)}</td>
                  <td style={cell}>{when(visitor.firstSeenAt)}</td>
                  <td style={cell}>{visitor.events}</td>
                  <td style={cell}>{[visitor.loggedIn ? "logged-in customer" : "", visitor.isBot ? "looks automated, ignored" : ""].filter(Boolean).join(", ")}</td>
                  <td style={cell}>
                    <s-link href={`/app/visitors/${visitor.id}`}>Interests and recommendations</s-link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </s-section>

      <s-section heading="What a first-time visitor would see on the home page">
        <s-paragraph>
          With nothing known about a visitor, the lists hold popular and new products with the sellers taking turns. The
          order changes from day to day and between visitors, so every seller gets seen.
        </s-paragraph>
        <RecoSections sections={preview} shop={shop} />
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
