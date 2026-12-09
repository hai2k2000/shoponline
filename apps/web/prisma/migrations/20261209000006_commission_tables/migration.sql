-- CreateEnum
CREATE TYPE "CommissionKind" AS ENUM ('PERCENT', 'AMOUNT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "commissionTableId" TEXT;

-- CreateTable
CREATE TABLE "CommissionTable" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionLine" (
    "id" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "productId" TEXT,
    "categoryId" TEXT,
    "kind" "CommissionKind" NOT NULL DEFAULT 'PERCENT',
    "value" DECIMAL(65,30) NOT NULL,

    CONSTRAINT "CommissionLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommissionLine_tableId_productId_key" ON "CommissionLine"("tableId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionLine_tableId_categoryId_key" ON "CommissionLine"("tableId", "categoryId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_commissionTableId_fkey" FOREIGN KEY ("commissionTableId") REFERENCES "CommissionTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionLine" ADD CONSTRAINT "CommissionLine_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "CommissionTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

