-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN "bankAccountName" TEXT,
ADD COLUMN "bankAccountNumber" TEXT,
ADD COLUMN "bankBin" TEXT,
ADD COLUMN "periodLockDate" TIMESTAMP(3),
ADD COLUMN "periodLockEnabled" BOOLEAN NOT NULL DEFAULT false;
