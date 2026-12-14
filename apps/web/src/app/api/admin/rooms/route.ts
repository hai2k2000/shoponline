import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { archiveBuilding, archivePriceBook, archiveRoom, archiveRoomType, saveBuilding, savePriceBook, saveRoom, saveRoomType, setPriceBookActive, setRoomClean } from "@/server/services/room-service";

const id = z.string().min(1).max(64);
const count = z.number().int().min(0).max(50);
const money = z.number().min(0).max(1_000_000_000);
const optionalText = (max: number) => z.string().trim().max(max).nullable().default(null).transform((value) => value || null);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("saveType"), id: id.nullable().default(null),
    code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(80),
    standardAdults: count.default(2), standardChildren: count.default(0), maxAdults: count.default(2), maxChildren: count.default(0),
    priceNight: money.default(0), priceSession: money.default(0), priceHour: money.default(0),
    extraHourPrice: money.default(0), extraAdultPrice: money.default(0), extraChildPrice: money.default(0),
    amenities: optionalText(300), description: optionalText(1000), buildingId: id.nullable().default(null),
  }),
  z.object({ action: z.literal("archiveType"), id }),
  z.object({ action: z.literal("saveRoom"), id: id.nullable().default(null), name: z.string().trim().min(1).max(60), roomTypeId: id, buildingId: id.nullable().default(null), area: optionalText(60), sortOrder: z.number().int().min(0).max(9999).default(0), note: optionalText(200) }),
  z.object({ action: z.literal("archiveRoom"), id }),
  z.object({ action: z.literal("setClean"), id, clean: z.boolean() }),
  z.object({
    action: z.literal("savePriceBook"), id: id.nullable().default(null),
    name: z.string().trim().min(1).max(80),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    priority: z.number().int().min(0).max(100).default(0),
    items: z.array(z.object({ roomTypeId: id, priceNight: money.nullable().default(null), priceSession: money.nullable().default(null), priceHour: money.nullable().default(null) })).max(200),
  }),
  z.object({ action: z.literal("setPriceBookActive"), id, active: z.boolean() }),
  z.object({ action: z.literal("archivePriceBook"), id }),
  z.object({ action: z.literal("saveBuilding"), id: id.nullable().default(null), name: z.string().trim().min(1).max(80), address: optionalText(200), phone: optionalText(30), note: optionalText(300), sortOrder: z.number().int().min(0).max(9999).default(0) }),
  z.object({ action: z.literal("archiveBuilding"), id }),
]);

/** Homestay: tòa nhà, hạng phòng và phòng (JSON only). Bản ghi mới thuộc chi nhánh đang làm việc. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    async (input, user) => {
      const branchId = (await currentBranch(user)).current?.id ?? null;
      return prisma.$transaction(async (tx) => {
        switch (input.action) {
          case "saveType": return saveRoomType(tx, { ...input, branchId }, user.id);
          case "archiveType": return archiveRoomType(tx, input.id, user.id);
          case "saveRoom": return saveRoom(tx, { ...input, branchId }, user.id);
          case "setClean": return setRoomClean(tx, input.id, input.clean, user.id);
          case "savePriceBook": return savePriceBook(tx, { ...input, branchId }, user.id);
          case "setPriceBookActive": return setPriceBookActive(tx, input.id, input.active, user.id);
          case "archivePriceBook": return archivePriceBook(tx, input.id, user.id);
          case "saveBuilding": return saveBuilding(tx, { ...input, branchId }, user.id);
          case "archiveBuilding": return archiveBuilding(tx, input.id, user.id);
          default: return archiveRoom(tx, input.id, user.id);
        }
      });
    },
    { forbidden: "Bạn không có quyền thiết lập phòng.", invalid: "Dữ liệu phòng không hợp lệ.", duplicate: "Mã hoặc tên bị trùng.", failed: "Không thể lưu phòng.", feature: "rooms" });
}
