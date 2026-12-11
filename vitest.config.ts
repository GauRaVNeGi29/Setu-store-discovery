import { defineConfig } from "vitest/config";

const testDb = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5432/setu_store_discovery_test";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    env: { DATABASE_URL: testDb, ALLOWED_SHOPS: "seller-panel-dev.myshopify.com" },
  },
});
