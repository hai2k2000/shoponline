-- CreateEnum
CREATE TYPE "DeliveryPartnerType" AS ENUM ('SELF', 'GHN', 'GHTK', 'VIETTEL_POST', 'OTHER');

-- CreateEnum
CREATE TYPE "ShippingFeePayer" AS ENUM ('SHOP', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "CodStatus" AS ENUM ('NONE', 'PENDING', 'RECONCILED');

-- CreateEnum
CREATE TYPE "CodReconciliationStatus" AS ENUM ('DRAFT', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "codAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "codStatus" "CodStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "feePayer" "ShippingFeePayer" NOT NULL DEFAULT 'SHOP',
ADD COLUMN     "partnerId" TEXT,
ADD COLUMN     "receiverAddress" TEXT,
ADD COLUMN     "receiverName" TEXT,
ADD COLUMN     "receiverPhone" TEXT,
ADD COLUMN     "reconciliationId" TEXT,
ADD COLUMN     "weightGram" INTEGER;

-- CreateTable
CREATE TABLE "DeliveryPartner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "DeliveryPartnerType" NOT NULL,
    "phone" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "config" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodReconciliation" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "status" "CodReconciliationStatus" NOT NULL DEFAULT 'DRAFT',
    "totalCod" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "totalFee" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "fund" "CashFund" NOT NULL DEFAULT 'BANK',
    "note" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CodReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPartner_name_key" ON "DeliveryPartner"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CodReconciliation_code_key" ON "CodReconciliation"("code");

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "DeliveryPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "CodReconciliation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodReconciliation" ADD CONSTRAINT "CodReconciliation_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "DeliveryPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
