
-- CreateEnum
CREATE TYPE "RoomCleanStatus" AS ENUM ('CLEAN', 'DIRTY');

-- CreateTable
CREATE TABLE "RoomType" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "branchId" TEXT,
    "standardAdults" INTEGER NOT NULL DEFAULT 2,
    "standardChildren" INTEGER NOT NULL DEFAULT 0,
    "maxAdults" INTEGER NOT NULL DEFAULT 2,
    "maxChildren" INTEGER NOT NULL DEFAULT 0,
    "priceNight" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "priceSession" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "priceHour" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "extraHourPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "extraAdultPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "extraChildPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "amenities" TEXT,
    "description" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoomType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "area" TEXT,
    "branchId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "cleanStatus" "RoomCleanStatus" NOT NULL DEFAULT 'CLEAN',
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RoomType_code_key" ON "RoomType"("code");

-- CreateIndex
CREATE INDEX "Room_roomTypeId_idx" ON "Room"("roomTypeId");

-- CreateIndex
CREATE INDEX "Room_branchId_idx" ON "Room"("branchId");

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

