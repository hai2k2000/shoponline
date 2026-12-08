import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { vnTodayIso } from "@/lib/store-settings";
import { archiveWorkShift, copyWeekSchedule, recordAttendance, saveWorkShift, setDaySchedule } from "@/server/services/work-schedule-service";

const id = z.string().min(1).max(64);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const instant = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const status = z.enum(["SCHEDULED", "PRESENT", "LATE", "EARLY_LEAVE", "LEAVE", "ABSENT"]);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveShift"), id: id.nullable().default(null), name: z.string().trim().min(1).max(60), startTime: clock, endTime: clock }),
  z.object({ action: z.literal("archiveShift"), id }),
  z.object({ action: z.literal("setDay"), userId: id, date: isoDate, workShiftIds: z.array(id).max(10), branchId: id.nullable().default(null) }),
  z.object({ action: z.literal("copyWeek"), fromWeek: isoDate, toWeek: isoDate, branchId: id.nullable().default(null) }),
  z.object({ action: z.literal("checkIn"), id }),
  z.object({ action: z.literal("checkOut"), id }),
  z.object({ action: z.literal("attendance"), id, status: status.nullable().default(null), checkIn: instant.nullable().default(null), checkOut: instant.nullable().default(null), note: z.string().trim().max(300).nullable().default(null) }),
]);

/** Ca làm, lịch làm việc và chấm công (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "users:write", schema,
    (input, user) => prisma.$transaction(async (tx) => {
      switch (input.action) {
        case "saveShift": return saveWorkShift(tx, input, user.id);
        case "archiveShift": return archiveWorkShift(tx, input.id, vnTodayIso(), user.id);
        case "setDay": return setDaySchedule(tx, input, user.id);
        case "copyWeek": return copyWeekSchedule(tx, input.fromWeek, input.toWeek, input.branchId, user.id);
        case "checkIn": return recordAttendance(tx, { action: "checkIn", id: input.id }, user.id);
        case "checkOut": return recordAttendance(tx, { action: "checkOut", id: input.id }, user.id);
        default: return recordAttendance(tx, { action: "update", id: input.id, status: input.status, checkIn: input.checkIn, checkOut: input.checkOut, note: input.note || null }, user.id);
      }
    }, { timeout: 30_000 }),
    { forbidden: "Bạn không có quyền xếp lịch, chấm công.", invalid: "Dữ liệu lịch làm việc không hợp lệ.", duplicate: "Nhân viên đã có ca này trong ngày.", failed: "Không thể lưu lịch làm việc." });
}
