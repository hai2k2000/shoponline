import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { saveCommissionTable, setCommissionTableStatus } from "@/server/services/commission-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    name: z.string().trim().min(1).max(80),
    note: z.string().trim().max(300).nullable().default(null),
    lines: z.array(z.object({ productId: id.nullable().default(null), categoryId: id.nullable().default(null), kind: z.enum(["PERCENT", "AMOUNT"]), value: z.number().finite().positive().max(100_000_000) })).min(1).max(500),
    userIds: z.array(id).max(500).default([]),
  }),
  z.object({ action: z.literal("status"), id, status: z.enum(["ACTIVE", "HIDDEN", "ARCHIVED"]) }),
]);

/** Bảng hoa hồng: lưu, ngừng áp dụng, xóa (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "users:write", schema,
    (input, user) => prisma.$transaction((tx) => (input.action === "save" ? saveCommissionTable(tx, input, user.id) : setCommissionTableStatus(tx, input.id, input.status, user.id))),
    { forbidden: "Bạn không có quyền sửa bảng hoa hồng.", invalid: "Bảng hoa hồng không hợp lệ.", failed: "Không thể lưu bảng hoa hồng." });
}
