import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { saveDishOptionGroup, setDishOptionGroupStatus } from "@/server/services/dish-option-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    name: z.string().trim().min(1).max(80),
    multiple: z.boolean(),
    allProducts: z.boolean(),
    categoryIds: z.array(id).max(200).default([]),
    productIds: z.array(id).max(500).default([]),
    options: z.array(z.object({ name: z.string().trim().max(60), price: z.number().int().min(0).max(100_000_000) })).min(1).max(30),
  }),
  z.object({ action: z.literal("status"), id, status: z.enum(["ACTIVE", "HIDDEN", "ARCHIVED"]) }),
]);

/** Ghi chú món (Tùy chọn): lưu nhóm, ngừng áp dụng, xóa (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema,
    (input, user) => prisma.$transaction((tx) => (input.action === "save" ? saveDishOptionGroup(tx, input, user.id) : setDishOptionGroupStatus(tx, input.id, input.status, user.id))),
    { forbidden: "Bạn không có quyền sửa thực đơn.", invalid: "Nhóm ghi chú không hợp lệ.", failed: "Không thể lưu nhóm ghi chú.", feature: "dishOptions" });
}
