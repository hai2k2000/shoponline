-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "buildingId" TEXT;

-- AlterTable
ALTER TABLE "RoomType" ADD COLUMN     "buildingId" TEXT;

-- CreateTable
CREATE TABLE "RoomBuilding" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "branchId" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoomBuilding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoomBuilding_branchId_idx" ON "RoomBuilding"("branchId");

-- CreateIndex
CREATE INDEX "Room_buildingId_idx" ON "Room"("buildingId");

-- AddForeignKey
ALTER TABLE "RoomType" ADD CONSTRAINT "RoomType_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "RoomBuilding"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "RoomBuilding"("id") ON DELETE SET NULL ON UPDATE CASCADE;

