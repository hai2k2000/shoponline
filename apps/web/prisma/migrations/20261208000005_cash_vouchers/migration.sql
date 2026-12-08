-- CreateEnum
CREATE TYPE "CashVoucherType" AS ENUM ('RECEIPT', 'PAYMENT');

-- CreateEnum
CREATE TYPE "CashFund" AS ENUM ('CASH', 'BANK');

-- CreateTable
CREATE TABLE "CashVoucher" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" "CashVoucherType" NOT NULL,
    "fund" "CashFund" NOT NULL DEFAULT 'CASH',
    "category" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "partnerName" TEXT,
    "customerId" TEXT,
    "supplierId" TEXT,
    "debtId" TEXT,
    "note" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CashVoucher_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CashVoucher_code_key" ON "CashVoucher"("code");

-- CreateIndex
CREATE INDEX "CashVoucher_occurredAt_idx" ON "CashVoucher"("occurredAt");

