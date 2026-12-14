-- CreateEnum
CREATE TYPE "RoomAssetCondition" AS ENUM ('GOOD', 'BROKEN', 'REPAIRING');

-- CreateTable
CREATE TABLE "RoomAsset" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "roomId" TEXT,
    "buildingId" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "value" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "purchaseDate" TIMESTAMP(3),
    "condition" "RoomAssetCondition" NOT NULL DEFAULT 'GOOD',
    "note" TEXT,
    "branchId" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoomAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomAssetRepair" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "vendor" TEXT,
    "cost" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "fixed" BOOLEAN NOT NULL DEFAULT true,
    "expenseId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoomAssetRepair_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RoomAsset_code_key" ON "RoomAsset"("code");

-- CreateIndex
CREATE INDEX "RoomAsset_roomId_idx" ON "RoomAsset"("roomId");

-- CreateIndex
CREATE INDEX "RoomAsset_buildingId_idx" ON "RoomAsset"("buildingId");

-- CreateIndex
CREATE INDEX "RoomAsset_branchId_idx" ON "RoomAsset"("branchId");

-- CreateIndex
CREATE INDEX "RoomAssetRepair_assetId_idx" ON "RoomAssetRepair"("assetId");

-- AddForeignKey
ALTER TABLE "RoomAsset" ADD CONSTRAINT "RoomAsset_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomAsset" ADD CONSTRAINT "RoomAsset_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "RoomBuilding"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomAssetRepair" ADD CONSTRAINT "RoomAssetRepair_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "RoomAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

