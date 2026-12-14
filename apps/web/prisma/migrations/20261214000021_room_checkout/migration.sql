-- AlterTable
ALTER TABLE "RoomBooking" ADD COLUMN     "orderId" TEXT;

-- CreateTable
CREATE TABLE "RoomBookingItem" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitId" TEXT,
    "unitName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" DECIMAL(65,30) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoomBookingItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoomBookingItem_bookingId_idx" ON "RoomBookingItem"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "RoomBooking_orderId_key" ON "RoomBooking"("orderId");

-- AddForeignKey
ALTER TABLE "RoomBookingItem" ADD CONSTRAINT "RoomBookingItem_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "RoomBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

