-- CreateEnum
CREATE TYPE "SurchargeKind" AS ENUM ('AMOUNT', 'PERCENT');

-- AlterEnum
ALTER TYPE "PrintTemplateType" ADD VALUE 'TAB_BILL';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "otherFees" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "surcharges" JSONB;

-- CreateTable
CREATE TABLE "Surcharge" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "SurchargeKind" NOT NULL DEFAULT 'AMOUNT',
    "value" DECIMAL(65,30) NOT NULL,
    "autoApply" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Surcharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Surcharge_code_key" ON "Surcharge"("code");

