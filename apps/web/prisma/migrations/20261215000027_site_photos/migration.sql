-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN     "publicAround" TEXT,
ADD COLUMN     "publicIntro" TEXT,
ADD COLUMN     "publicRules" TEXT;

-- CreateTable
CREATE TABLE "SitePhoto" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'GALLERY',
    "roomTypeId" TEXT,
    "alt" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "thumb" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SitePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SitePhoto_kind_sortOrder_idx" ON "SitePhoto"("kind", "sortOrder");

-- CreateIndex
CREATE INDEX "SitePhoto_roomTypeId_idx" ON "SitePhoto"("roomTypeId");

-- AddForeignKey
ALTER TABLE "SitePhoto" ADD CONSTRAINT "SitePhoto_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

