-- CreateEnum
CREATE TYPE "PrintTemplateType" AS ENUM ('ORDER', 'PURCHASE', 'STOCK_DOC', 'CASH_VOUCHER');

-- CreateTable
CREATE TABLE "PrintTemplate" (
    "id" TEXT NOT NULL,
    "type" "PrintTemplateType" NOT NULL,
    "name" TEXT NOT NULL,
    "paperSize" TEXT NOT NULL DEFAULT 'K80',
    "content" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrintTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrintTemplate_type_idx" ON "PrintTemplate"("type");

