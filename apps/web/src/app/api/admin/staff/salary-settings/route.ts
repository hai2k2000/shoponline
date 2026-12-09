import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { archiveSalaryComponent, deleteHoliday, saveHoliday, savePayrollSettings, saveSalaryComponent } from "@/server/services/salary-setting-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("settings"), lateFine: z.number().min(0).max(100_000_000), earlyFine: z.number().min(0).max(100_000_000), overtimeMultiplier: z.number().min(1).max(5), overtimeMinMinutes: z.number().int().min(0).max(240), standardMonthHours: z.number().int().min(1).max(400) }),
  z.object({ action: z.literal("holiday"), id: id.nullable().default(null), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), name: z.string().trim().min(1).max(80), multiplier: z.number().min(1).max(5) }),
  z.object({ action: z.literal("deleteHoliday"), id }),
  z.object({ action: z.literal("component"), id: id.nullable().default(null), userId: id, kind: z.enum(["ALLOWANCE", "DEDUCTION"]), name: z.string().trim().min(1).max(80), amount: z.number().positive().max(1_000_000_000), per: z.enum(["MONTH", "WORKDAY"]) }),
  z.object({ action: z.literal("deleteComponent"), id }),
]);

/** Thiết lập lương nâng cao: phạt, làm thêm giờ, ngày lễ, phụ cấp/giảm trừ (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "finance:write", schema,
    (input, user) => prisma.$transaction(async (tx): Promise<unknown> => {
      switch (input.action) {
        case "settings": return savePayrollSettings(tx, input, user.id);
        case "holiday": return saveHoliday(tx, input, user.id);
        case "deleteHoliday": return deleteHoliday(tx, input.id, user.id);
        case "component": return saveSalaryComponent(tx, input, user.id);
        default: return archiveSalaryComponent(tx, input.id, user.id);
      }
    }),
    { forbidden: "Bạn không có quyền sửa thiết lập lương.", invalid: "Thiết lập lương không hợp lệ.", duplicate: "Ngày lễ đã tồn tại.", failed: "Không thể lưu thiết lập lương." });
}
