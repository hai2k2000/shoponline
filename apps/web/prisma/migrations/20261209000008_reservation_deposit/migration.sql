-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('NONE', 'HELD', 'APPLIED', 'REFUNDED', 'FORFEITED');

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN     "depositAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "depositFund" "CashFund",
ADD COLUMN     "depositOrderId" TEXT,
ADD COLUMN     "depositSettledAt" TIMESTAMP(3),
ADD COLUMN     "depositStatus" "DepositStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "depositVoucherId" TEXT;

-- CreateIndex
CREATE INDEX "Reservation_depositStatus_depositSettledAt_idx" ON "Reservation"("depositStatus", "depositSettledAt");

