-- AlterTable
ALTER TABLE "Order" ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'ADMIN';

-- Backfill: orders placed through the storefront checkout were logged as PUBLIC_CHECKOUT.
UPDATE "Order" SET "channel" = 'WEB'
WHERE "id" IN (SELECT "entityId" FROM "ActivityLog" WHERE "action" = 'PUBLIC_CHECKOUT' AND "entityId" IS NOT NULL);
