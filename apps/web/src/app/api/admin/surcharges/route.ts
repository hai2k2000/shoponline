import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { saveSurcharge, setSurchargeStatus } from "@/server/services/surcharge-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    code: z.string().trim().max(20).nullable().default(null),
    name: z.string().trim().min(1).max(80),
    kind: z.enum(["AMOUNT", "PERCENT"]),
    value: z.number().finite().positive().max(1_000_000_000),
    autoApply: z.boolean().default(false),
    sortOrder: z.number().int().min(0).max(9999).default(0),
  }),
  z.object({ action: z.literal("status"), id, status: z.enum(["ACTIVE", "HIDDEN", "ARCHIVED"]) }),
]);

/** Thiết lập thu khác: lưu, ngừng áp dụng, xóa (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    (input, user) => prisma.$transaction((tx) => (input.action === "save" ? saveSurcharge(tx, input, user.id) : setSurchargeStatus(tx, input.id, input.status, user.id))),
    { forbidden: "Bạn không có quyền sửa thiết lập.", invalid: "Khoản thu khác không hợp lệ.", duplicate: "Mã thu khác đã được dùng.", failed: "Không thể lưu khoản thu khác." });
}
