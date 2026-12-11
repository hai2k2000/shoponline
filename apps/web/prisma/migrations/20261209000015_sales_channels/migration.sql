-- CreateEnum
CREATE TYPE "SalesChannelType" AS ENUM ('SHOPEE', 'TIKTOK_SHOP', 'LAZADA', 'FACEBOOK');

-- CreateEnum
CREATE TYPE "ChannelOrderStatus" AS ENUM ('NEW', 'CONFIRMED', 'SHIPPING', 'COMPLETED', 'CANCELLED', 'RETURNED', 'FAILED');

-- CreateEnum
CREATE TYPE "ChannelSyncAction" AS ENUM ('STOCK_PUSH', 'ORDER_PULL', 'STATUS_UPDATE', 'TEST');

-- CreateEnum
CREATE TYPE "ChannelSyncStatus" AS ENUM ('SUCCESS', 'FAILED', 'PARTIAL');

-- CreateTable
CREATE TABLE "SalesChannel" (
    "id" TEXT NOT NULL,
    "type" "SalesChannelType" NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "provider" TEXT NOT NULL DEFAULT 'MOCK',
    "shopId" TEXT,
    "config" JSONB,
    "secrets" TEXT,
    "branchId" TEXT,
    "autoSyncStock" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelProductLink" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "channelSku" TEXT NOT NULL,
    "channelItemId" TEXT,
    "channelName" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastPushedQuantity" INTEGER,
    "lastPushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelProductLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelOrder" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "channelOrderCode" TEXT NOT NULL,
    "status" "ChannelOrderStatus" NOT NULL DEFAULT 'NEW',
    "orderId" TEXT,
    "raw" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelSyncLog" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "action" "ChannelSyncAction" NOT NULL,
    "status" "ChannelSyncStatus" NOT NULL,
    "message" TEXT NOT NULL,
    "detail" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesChannel_type_key" ON "SalesChannel"("type");

-- CreateIndex
CREATE INDEX "ChannelProductLink_productId_idx" ON "ChannelProductLink"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelProductLink_channelId_channelSku_key" ON "ChannelProductLink"("channelId", "channelSku");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelProductLink_channelId_productId_key" ON "ChannelProductLink"("channelId", "productId");

-- CreateIndex
CREATE INDEX "ChannelOrder_orderId_idx" ON "ChannelOrder"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelOrder_channelId_channelOrderCode_key" ON "ChannelOrder"("channelId", "channelOrderCode");

-- CreateIndex
CREATE INDEX "ChannelSyncLog_channelId_createdAt_idx" ON "ChannelSyncLog"("channelId", "createdAt");

-- AddForeignKey
ALTER TABLE "ChannelProductLink" ADD CONSTRAINT "ChannelProductLink_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelProductLink" ADD CONSTRAINT "ChannelProductLink_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelOrder" ADD CONSTRAINT "ChannelOrder_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelOrder" ADD CONSTRAINT "ChannelOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelSyncLog" ADD CONSTRAINT "ChannelSyncLog_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

