-- CreateTable
CREATE TABLE "RoomPriceBook" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "weekdays" TEXT NOT NULL DEFAULT '',
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "branchId" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoomPriceBook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoomPriceBookItem" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "priceNight" DECIMAL(65,30),
    "priceSession" DECIMAL(65,30),
    "priceHour" DECIMAL(65,30),

    CONSTRAINT "RoomPriceBookItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoomPriceBookItem_roomTypeId_idx" ON "RoomPriceBookItem"("roomTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "RoomPriceBookItem_bookId_roomTypeId_key" ON "RoomPriceBookItem"("bookId", "roomTypeId");

-- AddForeignKey
ALTER TABLE "RoomPriceBookItem" ADD CONSTRAINT "RoomPriceBookItem_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "RoomPriceBook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomPriceBookItem" ADD CONSTRAINT "RoomPriceBookItem_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

