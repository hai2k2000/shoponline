-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "soldOutAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TableOrderItem" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelSource" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" TEXT;

-- CreateIndex
CREATE INDEX "TableOrderItem_cancelledAt_idx" ON "TableOrderItem"("cancelledAt");

