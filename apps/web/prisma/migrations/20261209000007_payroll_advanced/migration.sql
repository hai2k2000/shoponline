-- CreateEnum
CREATE TYPE "SalaryComponentKind" AS ENUM ('ALLOWANCE', 'DEDUCTION');

-- AlterTable
ALTER TABLE "PayrollItem" ADD COLUMN     "allowance" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "breakdown" JSONB,
ADD COLUMN     "earlyCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fixedDeduction" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "holidayPay" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "holidayShifts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "overtimeMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "overtimePay" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "penalty" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PayrollSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "lateFine" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "earlyFine" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "overtimeMultiplier" DECIMAL(65,30) NOT NULL DEFAULT 1.5,
    "overtimeMinMinutes" INTEGER NOT NULL DEFAULT 15,
    "standardMonthHours" INTEGER NOT NULL DEFAULT 208,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "multiplier" DECIMAL(65,30) NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryComponent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "SalaryComponentKind" NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "per" TEXT NOT NULL DEFAULT 'MONTH',
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryComponent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Holiday_date_key" ON "Holiday"("date");

-- CreateIndex
CREATE INDEX "SalaryComponent_userId_idx" ON "SalaryComponent"("userId");

-- AddForeignKey
ALTER TABLE "SalaryComponent" ADD CONSTRAINT "SalaryComponent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

