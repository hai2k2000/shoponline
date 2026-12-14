import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { OTA_CODES, OTA_SECRET_FIELDS } from "@/server/integrations/ota";
import { pullOta, pushOta, retryOtaReservation, saveOtaChannel, testOta } from "@/server/services/ota-service";

const code = z.enum(OTA_CODES as [string, ...string[]]).transform((value) => value as (typeof OTA_CODES)[number]);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"), code,
    enabled: z.boolean(), provider: z.string().max(10),
    propertyId: z.string().trim().max(60).nullable().default(null),
    autoSync: z.boolean().default(false),
    syncMinutes: z.number().int().min(5).max(1440).default(15),
    secrets: z.object(Object.fromEntries(OTA_SECRET_FIELDS.map((field) => [field.key, z.string().max(300).nullable().default(null)])) as Record<(typeof OTA_SECRET_FIELDS)[number]["key"], z.ZodDefault<z.ZodNullable<z.ZodString>>>).default({ username: null, apiKey: null }),
    maps: z.array(z.object({ roomTypeId: z.string().min(1).max(40), otaRoomCode: z.string().trim().max(60) })).max(100).default([]),
  }),
  z.object({ action: z.literal("test"), code }),
  z.object({ action: z.literal("push"), code }),
  z.object({ action: z.literal("pull"), code }),
  z.object({ action: z.literal("retry"), id: z.string().min(1).max(40) }),
]);

/** Kênh OTA (JSON only). Khóa API chỉ ghi, không bao giờ trả về trình duyệt. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema, async (input, user) => {
    switch (input.action) {
      case "save": return prisma.$transaction((tx) => saveOtaChannel(tx, input, user.id));
      case "test": return testOta(prisma, input.code, user.id);
      case "push": return pushOta(prisma, input.code, user.id);
      case "pull": return pullOta(prisma, input.code, user.id);
      case "retry": return retryOtaReservation(prisma, input.id, user.id);
    }
  }, { forbidden: "Bạn không có quyền thiết lập kênh OTA.", invalid: "Thiết lập kênh OTA không hợp lệ.", failed: "Không thể xử lý kênh OTA.", feature: "rooms" });
}
