-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "publishedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "RecRequest" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "visitorId" TEXT,
    "sessionId" TEXT,
    "placement" TEXT NOT NULL,
    "contextProductId" BIGINT,
    "algorithm" TEXT NOT NULL,
    "personalShare" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecItem" (
    "requestId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "productId" BIGINT NOT NULL,
    "source" TEXT NOT NULL,
    "impressedAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),

    CONSTRAINT "RecItem_pkey" PRIMARY KEY ("requestId","section","position")
);

-- CreateIndex
CREATE INDEX "RecRequest_shop_visitorId_createdAt_idx" ON "RecRequest"("shop", "visitorId", "createdAt");

-- CreateIndex
CREATE INDEX "RecRequest_createdAt_idx" ON "RecRequest"("createdAt");

-- CreateIndex
CREATE INDEX "RecItem_productId_idx" ON "RecItem"("productId");

-- AddForeignKey
ALTER TABLE "RecItem" ADD CONSTRAINT "RecItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RecRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

