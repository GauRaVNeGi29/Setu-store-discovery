-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visitor" (
    "shop" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "customerId" BIGINT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "isBot" BOOLEAN NOT NULL DEFAULT false,
    "botReason" TEXT,

    CONSTRAINT "Visitor_pkey" PRIMARY KEY ("shop","id")
);

-- CreateTable
CREATE TABLE "VisitorSession" (
    "shop" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastEventAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "landingPath" TEXT,
    "referrer" TEXT,
    "utm" JSONB,

    CONSTRAINT "VisitorSession_pkey" PRIMARY KEY ("shop","id")
);

-- CreateTable
CREATE TABLE "Event" (
    "shop" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "path" TEXT NOT NULL,
    "productId" BIGINT,
    "variantId" BIGINT,
    "collectionId" BIGINT,
    "seller" TEXT,
    "query" TEXT,
    "payload" JSONB NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("shop","id")
);

-- CreateTable
CREATE TABLE "DeletionLog" (
    "id" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "subjectType" TEXT NOT NULL,
    "subjectHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "visitors" INTEGER NOT NULL DEFAULT 0,
    "events" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletionLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Visitor_shop_customerId_idx" ON "Visitor"("shop", "customerId");

-- CreateIndex
CREATE INDEX "Visitor_shop_lastSeenAt_idx" ON "Visitor"("shop", "lastSeenAt");

-- CreateIndex
CREATE INDEX "VisitorSession_shop_visitorId_startedAt_idx" ON "VisitorSession"("shop", "visitorId", "startedAt");

-- CreateIndex
CREATE INDEX "Event_shop_visitorId_receivedAt_idx" ON "Event"("shop", "visitorId", "receivedAt");

-- CreateIndex
CREATE INDEX "Event_shop_name_receivedAt_idx" ON "Event"("shop", "name", "receivedAt");

-- CreateIndex
CREATE INDEX "Event_shop_productId_receivedAt_idx" ON "Event"("shop", "productId", "receivedAt");

-- CreateIndex
CREATE INDEX "Event_receivedAt_idx" ON "Event"("receivedAt");

-- CreateIndex
CREATE INDEX "DeletionLog_shop_createdAt_idx" ON "DeletionLog"("shop", "createdAt");

-- AddForeignKey
ALTER TABLE "VisitorSession" ADD CONSTRAINT "VisitorSession_shop_visitorId_fkey" FOREIGN KEY ("shop", "visitorId") REFERENCES "Visitor"("shop", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_shop_visitorId_fkey" FOREIGN KEY ("shop", "visitorId") REFERENCES "Visitor"("shop", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_shop_sessionId_fkey" FOREIGN KEY ("shop", "sessionId") REFERENCES "VisitorSession"("shop", "id") ON DELETE CASCADE ON UPDATE CASCADE;

