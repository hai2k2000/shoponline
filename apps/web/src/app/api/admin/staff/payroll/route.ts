import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { cancelPayroll, createPayroll, finalizePayroll, payPayroll, recalculatePayroll, updatePayrollItems } from "@/server/services/payroll-service";

const id = z.string().min(1).max(64);
const money = z.number().int().min(0).max(10_000_000_000);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), note: z.string().trim().max(300).nullable().default(null) }),
  z.object({ action: z.literal("recalculate"), id }),
  z.object({ action: z.literal("update"), id, note: z.string().trim().max(300).nullable().default(null), items: z.array(z.object({ id, bonus: money, deduction: money, note: z.string().trim().max(200).nullable().default(null) })).max(500) }),
  z.object({ action: z.literal("finalize"), id }),
  z.object({ action: z.literal("pay"), id, fund: z.enum(["CASH", "BANK"]), itemIds: z.array(id).max(500).nullable().default(null), branchId: id.nullable().default(null) }),
  z.object({ action: z.literal("cancel"), id }),
]);

/** Bảng lương (JSON only). Trả lương tạo phiếu chi "Chi trả lương" trong sổ quỹ. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "finance:write", schema,
    (input, user) => prisma.$transaction(async (tx) => {
      switch (input.action) {
        case "create": return createPayroll(tx, input.month, input.note || null, user.id);
        case "recalculate": return recalculatePayroll(tx, input.id, user.id);
        case "update": return updatePayrollItems(tx, input.id, input.items.map((item) => ({ ...item, note: item.note || null })), input.note || null, user.id);
        case "finalize": return finalizePayroll(tx, input.id, user.id);
        case "pay": return payPayroll(tx, input.id, { fund: input.fund, itemIds: input.itemIds, branchId: input.branchId }, user.id);
        default: return cancelPayroll(tx, input.id, user.id);
      }
    }, { timeout: 60_000 }),
    { forbidden: "Bạn không có quyền quản lý bảng lương.", invalid: "Dữ liệu bảng lương không hợp lệ.", duplicate: "Mã bảng lương bị trùng, vui lòng thử lại.", failed: "Không thể lưu bảng lương." });
}
