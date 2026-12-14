-- CreateTable
CREATE TABLE "OtaChannel" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "provider" TEXT NOT NULL DEFAULT 'MOCK',
    "propertyId" TEXT,
    "secrets" TEXT,
    "lastPulledAt" TIMESTAMP(3),
    "lastPushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OtaChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtaRoomMap" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "otaRoomCode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtaRoomMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtaReservation" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "otaCode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "bookingId" TEXT,
    "raw" JSONB NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OtaReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtaSyncLog" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtaSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OtaChannel_code_key" ON "OtaChannel"("code");

-- CreateIndex
CREATE UNIQUE INDEX "OtaRoomMap_channelId_otaRoomCode_key" ON "OtaRoomMap"("channelId", "otaRoomCode");

-- CreateIndex
CREATE UNIQUE INDEX "OtaRoomMap_channelId_roomTypeId_key" ON "OtaRoomMap"("channelId", "roomTypeId");

-- CreateIndex
CREATE INDEX "OtaReservation_bookingId_idx" ON "OtaReservation"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "OtaReservation_channelId_otaCode_key" ON "OtaReservation"("channelId", "otaCode");

-- CreateIndex
CREATE INDEX "OtaSyncLog_channelId_createdAt_idx" ON "OtaSyncLog"("channelId", "createdAt");

-- AddForeignKey
ALTER TABLE "OtaRoomMap" ADD CONSTRAINT "OtaRoomMap_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "OtaChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtaRoomMap" ADD CONSTRAINT "OtaRoomMap_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtaReservation" ADD CONSTRAINT "OtaReservation_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "OtaChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OtaSyncLog" ADD CONSTRAINT "OtaSyncLog_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "OtaChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

