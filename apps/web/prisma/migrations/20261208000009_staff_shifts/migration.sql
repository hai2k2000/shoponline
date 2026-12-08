-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'CLOSED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "sellerId" TEXT,
ADD COLUMN     "shiftId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "commissionPercent" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "phone" TEXT;

-- CreateTable
CREATE TABLE "CashierShift" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "ShiftStatus" NOT NULL DEFAULT 'OPEN',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "openingCash" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "expectedCash" DECIMAL(65,30),
    "countedCash" DECIMAL(65,30),
    "summary" JSONB,
    "note" TEXT,
    "closedById" TEXT,

    CONSTRAINT "CashierShift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CashierShift_userId_status_idx" ON "CashierShift"("userId", "status");

-- CreateIndex
CREATE INDEX "CashierShift_openedAt_idx" ON "CashierShift"("openedAt");

-- AddForeignKey
ALTER TABLE "CashierShift" ADD CONSTRAINT "CashierShift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "CashierShift"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill: the user who created an order (ActivityLog CREATE_ORDER) is its seller.
UPDATE "Order" o SET "sellerId" = l."userId"
FROM (
  SELECT DISTINCT ON ("entityId") "entityId", "userId"
  FROM "ActivityLog"
  WHERE "entityType" = 'Order' AND "action" IN ('CREATE_ORDER', 'CREATE') AND "userId" IS NOT NULL
  ORDER BY "entityId", "createdAt" ASC
) l
WHERE l."entityId" = o."id" AND o."sellerId" IS NULL;
