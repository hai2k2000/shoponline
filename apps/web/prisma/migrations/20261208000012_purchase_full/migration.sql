-- AlterTable
ALTER TABLE "CashVoucher" ADD COLUMN     "purchaseOrderId" TEXT;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "debtId" TEXT,
ADD COLUMN     "discount" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "paidAmount" DECIMAL(65,30) NOT NULL DEFAULT 0;

