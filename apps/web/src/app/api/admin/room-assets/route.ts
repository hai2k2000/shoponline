import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { addRepair, archiveAsset, saveAsset, setAssetCondition } from "@/server/services/room-asset-service";

const id = z.string().min(1).max(64);
const optionalText = (max: number) => z.string().trim().max(max).nullable().default(null).transform((value) => value || null);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"), id: id.nullable().default(null),
    code: optionalText(30), name: z.string().trim().min(1).max(120), group: z.string().trim().min(1).max(60),
    roomId: id.nullable().default(null), buildingId: id.nullable().default(null),
    quantity: z.number().int().min(1).max(10_000).default(1), value: z.number().min(0).max(10_000_000_000).default(0),
    purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null), note: optionalText(300),
  }),
  z.object({ action: z.literal("archive"), id }),
  z.object({ action: z.literal("setCondition"), id, condition: z.enum(["GOOD", "BROKEN", "REPAIRING"]), note: optionalText(300) }),
  z.object({ action: z.literal("repair"), id, description: z.string().trim().min(1).max(300), vendor: optionalText(120), cost: z.number().min(0).max(1_000_000_000).default(0), fixed: z.boolean().default(true) }),
]);

/** Homestay: tài sản phòng và khu chung, sửa chữa (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    async (input, user) => {
      const branchId = (await currentBranch(user)).current?.id ?? null;
      return prisma.$transaction(async (tx) => {
        switch (input.action) {
          case "save": return saveAsset(tx, { ...input, purchaseDate: input.purchaseDate ? new Date(`${input.purchaseDate}T00:00:00+07:00`) : null, branchId }, user.id);
          case "setCondition": return setAssetCondition(tx, input.id, input.condition, input.note, user.id);
          case "repair": return addRepair(tx, { assetId: input.id, description: input.description, vendor: input.vendor, cost: input.cost, fixed: input.fixed }, user.id);
          default: return archiveAsset(tx, input.id, user.id);
        }
      });
    },
    { forbidden: "Bạn không có quyền quản lý tài sản.", invalid: "Dữ liệu tài sản không hợp lệ.", duplicate: "Mã tài sản bị trùng.", failed: "Không thể lưu tài sản.", feature: "rooms" });
}
