import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { deleteAttribute, saveAttribute, saveBrand, seedDefaultAttributes, setBrandStatus } from "@/server/services/catalog-meta-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveBrand"), id: id.nullable().default(null), name: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal("brandStatus"), id, active: z.boolean() }),
  z.object({ action: z.literal("saveAttribute"), id: id.nullable().default(null), name: z.string().trim().min(1).max(30), values: z.array(z.string().max(40)).max(60), sortOrder: z.number().int().min(0).max(999).default(0) }),
  z.object({ action: z.literal("deleteAttribute"), id }),
  z.object({ action: z.literal("seedAttributes") }),
]);

/** Thương hiệu và thuộc tính chuẩn của hàng hóa (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema,
    (input, user) => prisma.$transaction(async (tx): Promise<unknown> => {
      switch (input.action) {
        case "saveBrand": return saveBrand(tx, input, user.id);
        case "brandStatus": return setBrandStatus(tx, input.id, input.active, user.id);
        case "saveAttribute": return saveAttribute(tx, input, user.id);
        case "deleteAttribute": return deleteAttribute(tx, input.id, user.id);
        default: return seedDefaultAttributes(tx, user.id);
      }
    }),
    { feature: "variants", forbidden: "Bạn không có quyền sửa thiết lập hàng hóa.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể lưu thiết lập hàng hóa." });
}
