-- AlterTable
ALTER TABLE "OtaChannel" ADD COLUMN     "autoSync" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autoSyncById" TEXT,
ADD COLUMN     "syncLockedUntil" TIMESTAMP(3),
ADD COLUMN     "syncMinutes" INTEGER NOT NULL DEFAULT 15;

