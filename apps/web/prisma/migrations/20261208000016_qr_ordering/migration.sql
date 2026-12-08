-- AlterTable
ALTER TABLE "DiningTable" ADD COLUMN     "qrToken" TEXT;

-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN     "qrOrderingEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "DiningTable_qrToken_key" ON "DiningTable"("qrToken");


-- Existing tables get a QR token right away.
UPDATE "DiningTable" SET "qrToken" = md5(random()::text || id || clock_timestamp()::text) WHERE "qrToken" IS NULL;
