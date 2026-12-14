/*
 * Việc chạy theo lịch trong tiến trình server: đồng bộ kênh OTA mỗi phút (kênh nào đến hạn mới chạy).
 * Nhiều bản server cùng chạy cũng an toàn: mỗi kênh có khóa trong DB (OtaChannel.syncLockedUntil).
 * Tắt bằng biến môi trường OTA_AUTO_SYNC=off.
 */
import { prisma } from "@/lib/prisma";
import { autoSyncOta } from "@/server/services/ota-service";

const TICK_MS = 60_000;
const scheduler = globalThis as typeof globalThis & { __otaAutoSync?: NodeJS.Timeout };

if (process.env.OTA_AUTO_SYNC !== "off" && !scheduler.__otaAutoSync) {
  let running = false;
  scheduler.__otaAutoSync = setInterval(() => {
    if (running) return;
    running = true;
    autoSyncOta(prisma)
      .then((results) => { for (const item of results) if (!item.ok) console.error(`OTA auto sync ${item.code}: ${item.message}`); })
      .catch((error) => console.error("OTA auto sync failed", error))
      .finally(() => { running = false; });
  }, TICK_MS);
  scheduler.__otaAutoSync.unref();
  console.log("OTA auto sync scheduler started (every 60s; set OTA_AUTO_SYNC=off to disable)");
}
