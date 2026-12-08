import type { AttendanceStatus, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { isoFromVnDate, vnDateFromIso } from "@/lib/store-settings";

/* ------------------------------------------------------------------ */
/* Ca làm, lịch làm việc và chấm công                                   */
/* ------------------------------------------------------------------ */

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_SCHEDULE_COPY = 2_000;

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  SCHEDULED: "Chưa chấm công",
  PRESENT: "Đúng giờ",
  LATE: "Đi muộn",
  EARLY_LEAVE: "Về sớm",
  LEAVE: "Nghỉ có phép",
  ABSENT: "Nghỉ không phép",
};

/** Trạng thái được tính là có đi làm (tính công, tính lương theo ca). */
export const WORKED_STATUSES: AttendanceStatus[] = ["PRESENT", "LATE", "EARLY_LEAVE"];

/** Đi muộn hoặc về sớm quá số phút này mới bị đánh dấu. */
export const ATTENDANCE_GRACE_MINUTES = 5;

export function parseClock(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) throw new AdminFormError("VALIDATION_ERROR", "Giờ phải có dạng HH:MM, ví dụ 07:30.");
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Độ dài ca (phút); ca qua đêm khi giờ kết thúc ≤ giờ bắt đầu. */
export function shiftMinutes(shift: { startTime: string; endTime: string }) {
  const start = parseClock(shift.startTime);
  const end = parseClock(shift.endTime);
  return end > start ? end - start : end + 24 * 60 - start;
}

/** Thời điểm bắt đầu và kết thúc của ca trong ngày `date` (00:00 giờ Việt Nam). */
export function shiftWindow(date: Date, shift: { startTime: string; endTime: string }) {
  const start = new Date(date.getTime() + parseClock(shift.startTime) * 60_000);
  return { start, end: new Date(start.getTime() + shiftMinutes(shift) * 60_000) };
}

/** Phút làm việc để tính lương theo giờ: theo giờ vào/ra nếu đủ, không thì theo độ dài ca. */
export function workedMinutesOf(status: AttendanceStatus, checkIn: Date | null, checkOut: Date | null, shift: { startTime: string; endTime: string }) {
  if (!WORKED_STATUSES.includes(status)) return 0;
  if (checkIn && checkOut) return Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000));
  return shiftMinutes(shift);
}

/** Trạng thái tự động theo giờ vào/ra so với ca. */
export function autoStatus(date: Date, shift: { startTime: string; endTime: string }, checkIn: Date | null, checkOut: Date | null): AttendanceStatus {
  if (!checkIn) return "SCHEDULED";
  const window = shiftWindow(date, shift);
  const grace = ATTENDANCE_GRACE_MINUTES * 60_000;
  if (checkIn.getTime() > window.start.getTime() + grace) return "LATE";
  if (checkOut && checkOut.getTime() < window.end.getTime() - grace) return "EARLY_LEAVE";
  return "PRESENT";
}

/** Thứ Hai của tuần chứa ngày `iso` ("YYYY-MM-DD"), dạng "YYYY-MM-DD". */
export function weekStartIso(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  return new Date(date.getTime() - weekday * DAY_MS).toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number) {
  return new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export async function saveWorkShift(tx: Prisma.TransactionClient, input: { id: string | null; name: string; startTime: string; endTime: string }, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên ca.");
  if (parseClock(input.startTime) === parseClock(input.endTime)) throw new AdminFormError("VALIDATION_ERROR", "Giờ bắt đầu và kết thúc phải khác nhau.");
  const duplicate = await tx.workShift.findFirst({ where: { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", "Đã có ca cùng tên.");
  const data = { name, startTime: input.startTime.trim(), endTime: input.endTime.trim() };
  if (input.id) {
    const before = await tx.workShift.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy ca làm.");
    const shift = await tx.workShift.update({ where: { id: input.id }, data });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "WorkShift", entityId: shift.id, description: `Cập nhật ca ${shift.name} (${shift.startTime} - ${shift.endTime})` } });
    return shift;
  }
  const shift = await tx.workShift.create({ data });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "WorkShift", entityId: shift.id, description: `Tạo ca ${shift.name} (${shift.startTime} - ${shift.endTime})` } });
  return shift;
}

/** Ngừng dùng ca (xóa mềm). Lịch đã xếp từ hôm nay trở đi mà chưa chấm công sẽ bị bỏ. */
export async function archiveWorkShift(tx: Prisma.TransactionClient, id: string, todayIso: string, userId: string) {
  const shift = await tx.workShift.findUnique({ where: { id } });
  if (!shift || shift.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy ca làm.");
  const removed = await tx.workSchedule.deleteMany({ where: { workShiftId: id, status: "SCHEDULED", checkIn: null, date: { gte: vnDateFromIso(todayIso) } } });
  await tx.workShift.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "WorkShift", entityId: id, description: `Ngừng dùng ca ${shift.name}${removed.count ? `, bỏ ${removed.count} lịch chưa làm` : ""}` } });
  return { removed: removed.count };
}

/**
 * Đặt các ca của một nhân viên trong một ngày. Ca mới được thêm; ca bị bỏ chọn bị xóa
 * nếu chưa chấm công. Ca đã chấm công không bỏ được.
 */
export async function setDaySchedule(tx: Prisma.TransactionClient, input: { userId: string; date: string; workShiftIds: string[]; branchId: string | null }, actorId: string) {
  if (!isIsoDate(input.date)) throw new AdminFormError("VALIDATION_ERROR", "Ngày không hợp lệ.");
  const date = vnDateFromIso(input.date);
  const staff = await tx.user.findUnique({ where: { id: input.userId }, select: { id: true, name: true, status: true } });
  if (!staff || staff.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy nhân viên.");
  const wanted = [...new Set(input.workShiftIds)];
  const shifts = await tx.workShift.findMany({ where: { id: { in: wanted }, status: "ACTIVE" }, select: { id: true, name: true } });
  if (shifts.length !== wanted.length) throw new AdminFormError("VALIDATION_ERROR", "Có ca không còn sử dụng.");
  const existing = await tx.workSchedule.findMany({ where: { userId: input.userId, date }, include: { workShift: { select: { name: true } } } });
  const remove = existing.filter((row) => !wanted.includes(row.workShiftId));
  const locked = remove.find((row) => row.status !== "SCHEDULED" || row.checkIn);
  if (locked) throw new AdminFormError("BUSINESS_RULE_ERROR", `${locked.workShift.name} đã chấm công, không bỏ khỏi lịch được.`);
  const add = wanted.filter((id) => !existing.some((row) => row.workShiftId === id));
  if (remove.length) await tx.workSchedule.deleteMany({ where: { id: { in: remove.map((row) => row.id) } } });
  if (add.length) await tx.workSchedule.createMany({ data: add.map((workShiftId) => ({ userId: input.userId, workShiftId, date, branchId: input.branchId })), skipDuplicates: true });
  if (add.length || remove.length) {
    const names = (ids: string[]) => ids.map((id) => shifts.find((shift) => shift.id === id)?.name || existing.find((row) => row.workShiftId === id)?.workShift.name || "").join(", ");
    const parts = [add.length ? `thêm ${names(add)}` : "", remove.length ? `bỏ ${names(remove.map((row) => row.workShiftId))}` : ""].filter(Boolean).join("; ");
    await tx.activityLog.create({ data: { userId: actorId, action: "UPDATE", entityType: "WorkSchedule", entityId: input.userId, description: `Xếp lịch ${staff.name} ngày ${input.date}: ${parts}` } });
  }
  return { added: add.length, removed: remove.length };
}

/** Sao chép lịch của một tuần sang tuần khác (bỏ qua ca đã có, ca đã ngừng dùng, nhân viên đã nghỉ). */
export async function copyWeekSchedule(tx: Prisma.TransactionClient, fromWeek: string, toWeek: string, branchId: string | null, actorId: string) {
  if (!isIsoDate(fromWeek) || !isIsoDate(toWeek)) throw new AdminFormError("VALIDATION_ERROR", "Tuần không hợp lệ.");
  const from = weekStartIso(fromWeek);
  const to = weekStartIso(toWeek);
  if (from === to) throw new AdminFormError("VALIDATION_ERROR", "Chọn tuần khác để sao chép.");
  const source = await tx.workSchedule.findMany({
    where: { date: { gte: vnDateFromIso(from), lt: vnDateFromIso(addDaysIso(from, 7)) }, workShift: { status: "ACTIVE" }, user: { status: { not: "ARCHIVED" } }, ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}) },
    select: { userId: true, workShiftId: true, date: true, branchId: true },
    take: MAX_SCHEDULE_COPY,
  });
  const offset = vnDateFromIso(to).getTime() - vnDateFromIso(from).getTime();
  const created = await tx.workSchedule.createMany({
    data: source.map((row) => ({ userId: row.userId, workShiftId: row.workShiftId, date: new Date(row.date.getTime() + offset), branchId: row.branchId })),
    skipDuplicates: true,
  });
  await tx.activityLog.create({ data: { userId: actorId, action: "CREATE", entityType: "WorkSchedule", entityId: to, description: `Sao chép lịch tuần ${from} sang tuần ${to}: ${created.count} ca` } });
  return { created: created.count };
}

export type AttendanceInput =
  | { action: "checkIn"; id: string; at?: Date | null }
  | { action: "checkOut"; id: string; at?: Date | null }
  | { action: "update"; id: string; status: AttendanceStatus | null; checkIn: Date | null; checkOut: Date | null; note: string | null };

/** Chấm công một ca: vào ca, ra ca, hoặc sửa tay (trạng thái, giờ vào/ra, ghi chú). */
export async function recordAttendance(tx: Prisma.TransactionClient, input: AttendanceInput, actorId: string) {
  await tx.$queryRaw`SELECT id FROM "WorkSchedule" WHERE id = ${input.id} FOR UPDATE`;
  const row = await tx.workSchedule.findUnique({ where: { id: input.id }, include: { workShift: true, user: { select: { name: true } } } });
  if (!row) throw new AdminFormError("NOT_FOUND", "Không tìm thấy lịch làm việc.");
  const now = new Date();
  let checkIn = row.checkIn;
  let checkOut = row.checkOut;
  let status: AttendanceStatus;
  let note = row.note;
  if (input.action === "checkIn") {
    if (row.checkIn) throw new AdminFormError("BUSINESS_RULE_ERROR", "Ca này đã chấm vào.");
    checkIn = input.at || now;
    status = autoStatus(row.date, row.workShift, checkIn, null);
  } else if (input.action === "checkOut") {
    if (!row.checkIn) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa chấm vào ca.");
    if (row.checkOut) throw new AdminFormError("BUSINESS_RULE_ERROR", "Ca này đã chấm ra.");
    checkOut = input.at || now;
    status = row.status === "LATE" ? "LATE" : autoStatus(row.date, row.workShift, checkIn, checkOut);
  } else {
    checkIn = input.checkIn;
    checkOut = input.checkOut;
    note = input.note;
    status = input.status || autoStatus(row.date, row.workShift, checkIn, checkOut);
    if (!WORKED_STATUSES.includes(status) && status !== "SCHEDULED") {
      checkIn = null;
      checkOut = null;
    }
  }
  if (checkIn && checkOut && checkOut.getTime() <= checkIn.getTime()) throw new AdminFormError("VALIDATION_ERROR", "Giờ ra phải sau giờ vào.");
  if ((checkIn && checkIn.getTime() > now.getTime() + 60_000) || (checkOut && checkOut.getTime() > now.getTime() + 60_000)) throw new AdminFormError("VALIDATION_ERROR", "Không chấm công cho thời điểm trong tương lai.");
  const workedMinutes = workedMinutesOf(status, checkIn, checkOut, row.workShift);
  const saved = await tx.workSchedule.update({ where: { id: row.id }, data: { checkIn, checkOut, status, note, workedMinutes } });
  const label = input.action === "checkIn" ? "vào ca" : input.action === "checkOut" ? "ra ca" : `cập nhật: ${ATTENDANCE_LABELS[status]}`;
  await tx.activityLog.create({ data: { userId: actorId, action: "UPDATE", entityType: "WorkSchedule", entityId: row.id, description: `Chấm công ${row.user.name}, ${row.workShift.name} ngày ${isoFromVnDate(row.date)}: ${label}` } });
  return saved;
}
