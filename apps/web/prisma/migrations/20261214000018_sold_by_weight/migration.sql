-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "scaleCode" TEXT,
ADD COLUMN     "soldByWeight" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "Product_scaleCode_key" ON "Product"("scaleCode");

