-- CreateEnum
CREATE TYPE "RoomStayType" AS ENUM ('NIGHT', 'SESSION', 'HOUR');

-- CreateEnum
CREATE TYPE "RoomBookingStatus" AS ENUM ('BOOKED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "RoomBooking" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "branchId" TEXT,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "phone" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'Khách đến trực tiếp',
    "roomTypeId" TEXT NOT NULL,
    "roomId" TEXT,
    "stayType" "RoomStayType" NOT NULL DEFAULT 'NIGHT',
    "checkInAt" TIMESTAMP(3) NOT NULL,
    "checkOutAt" TIMESTAMP(3) NOT NULL,
    "adults" INTEGER NOT NULL DEFAULT 1,
    "children" INTEGER NOT NULL DEFAULT 0,
    "estimatedAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "note" TEXT,
    "status" "RoomBookingStatus" NOT NULL DEFAULT 'BOOKED',
    "cancelReason" TEXT,
    "checkedInAt" TIMESTAMP(3),
    "checkedOutAt" TIMESTAMP(3),
    "depositAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "depositFund" "CashFund",
    "depositStatus" "DepositStatus" NOT NULL DEFAULT 'NONE',
    "depositVoucherId" TEXT,
    "depositSettledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoomBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RoomBooking_code_key" ON "RoomBooking"("code");

-- CreateIndex
CREATE INDEX "RoomBooking_status_checkInAt_idx" ON "RoomBooking"("status", "checkInAt");

-- CreateIndex
CREATE INDEX "RoomBooking_roomTypeId_checkInAt_idx" ON "RoomBooking"("roomTypeId", "checkInAt");

-- CreateIndex
CREATE INDEX "RoomBooking_roomId_checkInAt_idx" ON "RoomBooking"("roomId", "checkInAt");

-- CreateIndex
CREATE INDEX "RoomBooking_depositStatus_depositSettledAt_idx" ON "RoomBooking"("depositStatus", "depositSettledAt");

-- AddForeignKey
ALTER TABLE "RoomBooking" ADD CONSTRAINT "RoomBooking_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoomBooking" ADD CONSTRAINT "RoomBooking_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

