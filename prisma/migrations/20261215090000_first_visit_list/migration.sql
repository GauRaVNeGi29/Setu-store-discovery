-- What the team sets by hand for first-time visitors: the heading of their
-- main row and the products shown first in it.

-- CreateTable
CREATE TABLE "FirstVisitList" (
    "shop" TEXT NOT NULL,
    "heading" TEXT,
    "productIds" BIGINT[],
    "fill" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FirstVisitList_pkey" PRIMARY KEY ("shop")
);
