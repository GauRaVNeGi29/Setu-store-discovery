import { defineConfig } from "vitest/config";

const testDb = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5432/setu_store_discovery_test";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL: testDb,
      ALLOWED_SHOPS: "seller-panel-dev.myshopify.com",
      // Made-up app credentials, so that the tests can sign app proxy requests the way Shopify does.
      SHOPIFY_API_KEY: "test-key",
      SHOPIFY_API_SECRET: "test-secret",
      SHOPIFY_APP_URL: "https://discovery.test",
      SCOPES: "read_products",
    },
  },
});
