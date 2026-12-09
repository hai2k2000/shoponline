import type { CashFund, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { vnDateFromIso } from "@/lib/store-settings";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { staffSalesReport } from "@/server/services/staff-service";
import { shiftMinutes, shiftWindow, WORKED_STATUSES } from "@/server/services/work-schedule-service";

/* ------------------------------------------------------------------ */
/* Bảng lương                                                          */
/* ------------------------------------------------------------------ */

export const SALARY_TYPE_LABELS: Record<string, string> = { NONE: "Không tính lương", SHIFT: "Theo ca", HOUR: "Theo giờ", MONTH: "Cố định tháng" };
export const PAYROLL_CATEGORY = "Chi trả lương";

export function isMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Khoảng thời gian của tháng "YYYY-MM" theo giờ Việt Nam. */
export function monthBounds(month: string) {
  if (!isMonth(month)) throw new AdminFormError("VALIDATION_ERROR", "Tháng không hợp lệ.");
  const [year, mon] = month.split("-").map(Number);
  const next = mon === 12 ? `${year + 1}-01` : `${year}-${String(mon + 1).padStart(2, "0")}`;
  return { gte: vnDateFromIso(`${month}-01`), lt: vnDateFromIso(`${next}-01`) };
}

export function baseSalaryOf(salaryType: string, rate: number, workedShifts: number, workedMinutes: number) {
  if (salaryType === "SHIFT") return Math.round(rate * workedShifts);
  if (salaryType === "HOUR") return Math.round((rate * workedMinutes) / 60);
  if (salaryType === "MONTH") return Math.round(rate);
  return 0;
}

type TotalParts = { baseSalary: number; commission: number; bonus: number; deduction: number; overtimePay?: number; holidayPay?: number; allowance?: number; penalty?: number; fixedDeduction?: number };

/** Thực lĩnh = lương chính + làm thêm + ngày lễ + phụ cấp + hoa hồng + thưởng − phạt − giảm trừ cố định − giảm trừ khác. */
export function itemTotal(item: TotalParts) {
  const plus = item.baseSalary + (item.overtimePay || 0) + (item.holidayPay || 0) + (item.allowance || 0) + item.commission + item.bonus;
  const minus = (item.penalty || 0) + (item.fixedDeduction || 0) + item.deduction;
  return Math.max(0, Math.round(plus - minus));
}

/** Số tiền của các phần đã lưu trên một dòng lương (Decimal → number). */
function storedParts(item: { baseSalary: unknown; commission: unknown; overtimePay: unknown; holidayPay: unknown; allowance: unknown; penalty: unknown; fixedDeduction: unknown }) {
  return { baseSalary: Number(item.baseSalary), commission: Number(item.commission), overtimePay: Number(item.overtimePay), holidayPay: Number(item.holidayPay), allowance: Number(item.allowance), penalty: Number(item.penalty), fixedDeduction: Number(item.fixedDeduction) };
}

export type PayrollSettings = { lateFine: number; earlyFine: number; overtimeMultiplier: number; overtimeMinMinutes: number; standardMonthHours: number };

export async function payrollSettings(db: Pick<Prisma.TransactionClient, "payrollSetting">): Promise<PayrollSettings> {
  const row = await db.payrollSetting.findUnique({ where: { id: "default" } });
  return {
    lateFine: Number(row?.lateFine ?? 0),
    earlyFine: Number(row?.earlyFine ?? 0),
    overtimeMultiplier: Number(row?.overtimeMultiplier ?? 1.5),
    overtimeMinMinutes: row?.overtimeMinMinutes ?? 15,
    standardMonthHours: row?.standardMonthHours ?? 208,
  };
}

/** Lương một giờ của nhân viên cho một ca (để tính làm thêm, ngày lễ). */
export function hourlyRate(salaryType: string, rate: number, shiftMinutesValue: number, standardMonthHours: number) {
  if (salaryType === "HOUR") return rate;
  if (salaryType === "SHIFT") return shiftMinutesValue > 0 ? (rate * 60) / shiftMinutesValue : 0;
  if (salaryType === "MONTH") return standardMonthHours > 0 ? rate / standardMonthHours : 0;
  return 0;
}

export type PayrollLine = {
  userId: string;
  userName: string;
  salaryType: string;
  salaryRate: number;
  scheduledShifts: number;
  workedShifts: number;
  workedMinutes: number;
  baseSalary: number;
  overtimeMinutes: number;
  overtimePay: number;
  holidayShifts: number;
  holidayPay: number;
  allowance: number;
  lateCount: number;
  earlyCount: number;
  penalty: number;
  fixedDeduction: number;
  breakdown: Array<{ kind: "ALLOWANCE" | "DEDUCTION"; name: string; amount: number }>;
  commission: number;
};

/**
 * Tính lương tháng từ lịch làm việc, chấm công, thiết lập lương, hoa hồng doanh số và thiết lập lương nâng cao:
 * làm thêm giờ (ra ca trễ hơn giờ kết thúc), ngày lễ (hệ số), phụ cấp/giảm trừ cố định, phạt đi muộn/về sớm.
 */
export async function computePayrollLines(db: Prisma.TransactionClient, month: string): Promise<PayrollLine[]> {
  const bounds = monthBounds(month);
  const [users, schedules, sales, settings, holidays, components] = await Promise.all([
    db.user.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, salaryType: true, salaryRate: true } }),
    db.workSchedule.findMany({ where: { date: bounds }, select: { userId: true, date: true, status: true, checkIn: true, checkOut: true, workedMinutes: true, workShift: { select: { startTime: true, endTime: true } } } }),
    staffSalesReport(db, bounds),
    payrollSettings(db),
    db.holiday.findMany({ where: { date: bounds }, select: { date: true, multiplier: true } }),
    db.salaryComponent.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { userId: true, kind: true, name: true, amount: true, per: true } }),
  ]);
  const commission = new Map(sales.map((row) => [row.userId, row.commission]));
  const holidayOf = new Map(holidays.map((row) => [row.date.getTime(), Number(row.multiplier)]));
  const lines: PayrollLine[] = [];
  for (const user of users) {
    const mine = schedules.filter((row) => row.userId === user.id);
    const worked = mine.filter((row) => WORKED_STATUSES.includes(row.status));
    const workedMinutes = worked.reduce((sum, row) => sum + row.workedMinutes, 0);
    const rate = Number(user.salaryRate);
    let overtimeMinutes = 0;
    let overtimePay = 0;
    let holidayShifts = 0;
    let holidayPay = 0;
    for (const row of worked) {
      const length = shiftMinutes(row.workShift);
      const hourly = hourlyRate(user.salaryType, rate, length, settings.standardMonthHours);
      if (row.checkIn && row.checkOut) {
        const extra = Math.round((row.checkOut.getTime() - shiftWindow(row.date, row.workShift).end.getTime()) / 60_000);
        if (extra >= settings.overtimeMinMinutes) {
          overtimeMinutes += extra;
          // Theo giờ đã được trả giờ làm thêm trong lương chính, chỉ cộng phần chênh hệ số.
          const factor = user.salaryType === "HOUR" ? settings.overtimeMultiplier - 1 : settings.overtimeMultiplier;
          overtimePay += (hourly * extra * Math.max(0, factor)) / 60;
        }
      }
      const multiplier = holidayOf.get(row.date.getTime());
      if (multiplier && multiplier > 1) {
        holidayShifts += 1;
        const shiftPay = user.salaryType === "SHIFT" ? rate : (hourly * row.workedMinutes) / 60;
        holidayPay += shiftPay * (multiplier - 1);
      }
    }
    const lateCount = mine.filter((row) => row.status === "LATE").length;
    const earlyCount = mine.filter((row) => row.status === "EARLY_LEAVE").length;
    const breakdown = components
      .filter((row) => row.userId === user.id)
      .map((row) => ({ kind: row.kind, name: row.name, amount: Math.round(Number(row.amount) * (row.per === "WORKDAY" ? worked.length : 1)) }))
      .filter((row) => row.amount > 0);
    const line: PayrollLine = {
      userId: user.id,
      userName: user.name,
      salaryType: user.salaryType,
      salaryRate: rate,
      scheduledShifts: mine.length,
      workedShifts: worked.length,
      workedMinutes,
      baseSalary: baseSalaryOf(user.salaryType, rate, worked.length, workedMinutes),
      overtimeMinutes,
      overtimePay: Math.round(overtimePay),
      holidayShifts,
      holidayPay: Math.round(holidayPay),
      allowance: breakdown.filter((row) => row.kind === "ALLOWANCE").reduce((sum, row) => sum + row.amount, 0),
      lateCount,
      earlyCount,
      penalty: Math.round(lateCount * settings.lateFine + earlyCount * settings.earlyFine),
      fixedDeduction: breakdown.filter((row) => row.kind === "DEDUCTION").reduce((sum, row) => sum + row.amount, 0),
      breakdown,
      commission: commission.get(user.id) || 0,
    };
    if (user.salaryType !== "NONE" || line.commission > 0 || line.scheduledShifts > 0 || breakdown.length) lines.push(line);
  }
  return lines;
}

async function lockPayroll(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Payroll" WHERE id = ${id} FOR UPDATE`;
  const payroll = await tx.payroll.findUnique({ where: { id }, include: { items: true } });
  if (!payroll) throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng lương.");
  return payroll;
}

async function refreshTotals(tx: Prisma.TransactionClient, id: string) {
  const items = await tx.payrollItem.findMany({ where: { payrollId: id }, select: { total: true, paidAmount: true } });
  return tx.payroll.update({
    where: { id },
    data: { totalAmount: items.reduce((sum, item) => sum + Number(item.total), 0), paidAmount: items.reduce((sum, item) => sum + Number(item.paidAmount), 0) },
  });
}

export async function createPayroll(tx: Prisma.TransactionClient, month: string, note: string | null, userId: string) {
  if (!isMonth(month)) throw new AdminFormError("VALIDATION_ERROR", "Tháng không hợp lệ.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payroll:${month}`}))`;
  const active = await tx.payroll.findFirst({ where: { month, status: { not: "CANCELLED" } }, select: { code: true } });
  if (active) throw new AdminFormError("BUSINESS_RULE_ERROR", `Tháng ${month} đã có bảng lương ${active.code}.`);
  const lines = await computePayrollLines(tx, month);
  if (!lines.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa có nhân viên nào có thiết lập lương, lịch làm việc hoặc hoa hồng trong tháng này.");
  const previous = await tx.payroll.count({ where: { month } });
  const code = `BL${month.replace("-", "")}${previous ? `-${previous + 1}` : ""}`;
  const payroll = await tx.payroll.create({
    data: {
      code,
      month,
      note,
      createdById: userId,
      items: { create: lines.map((line) => ({ ...line, bonus: 0, deduction: 0, total: itemTotal({ ...line, bonus: 0, deduction: 0 }) })) },
    },
  });
  const saved = await refreshTotals(tx, payroll.id);
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Payroll", entityId: payroll.id, description: `Tạo bảng lương ${code} tháng ${month}: ${lines.length} nhân viên, ${Number(saved.totalAmount).toLocaleString("vi-VN")}đ` } });
  return saved;
}

/** Tính lại số công, lương cơ bản và hoa hồng (giữ thưởng, giảm trừ, ghi chú đã nhập). */
export async function recalculatePayroll(tx: Prisma.TransactionClient, id: string, userId: string) {
  const payroll = await lockPayroll(tx, id);
  if (payroll.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ tính lại được bảng lương tạm tính.");
  const lines = await computePayrollLines(tx, payroll.month);
  const kept = new Map(payroll.items.map((item) => [item.userId, item]));
  for (const line of lines) {
    const old = kept.get(line.userId);
    const bonus = old ? Number(old.bonus) : 0;
    const deduction = old ? Number(old.deduction) : 0;
    const data = { ...line, bonus, deduction, total: itemTotal({ ...line, bonus, deduction }) };
    if (old) await tx.payrollItem.update({ where: { id: old.id }, data });
    else await tx.payrollItem.create({ data: { ...data, payrollId: id } });
    kept.delete(line.userId);
  }
  const stale = [...kept.values()].filter((item) => !Number(item.bonus) && !Number(item.deduction));
  if (stale.length) await tx.payrollItem.deleteMany({ where: { id: { in: stale.map((item) => item.id) } } });
  const saved = await refreshTotals(tx, id);
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Payroll", entityId: id, description: `Tính lại bảng lương ${payroll.code}: ${Number(saved.totalAmount).toLocaleString("vi-VN")}đ` } });
  return saved;
}

export async function updatePayrollItems(tx: Prisma.TransactionClient, id: string, items: Array<{ id: string; bonus: number; deduction: number; note: string | null }>, note: string | null, userId: string) {
  const payroll = await lockPayroll(tx, id);
  if (payroll.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", "Bảng lương đã chốt, không sửa được.");
  const byId = new Map(payroll.items.map((item) => [item.id, item]));
  const changes: string[] = [];
  for (const input of items) {
    const item = byId.get(input.id);
    if (!item) throw new AdminFormError("VALIDATION_ERROR", "Dòng lương không thuộc bảng lương này.");
    const bonus = Math.round(input.bonus);
    const deduction = Math.round(input.deduction);
    if (bonus === Number(item.bonus) && deduction === Number(item.deduction) && (input.note || null) === item.note) continue;
    const total = itemTotal({ ...storedParts(item), bonus, deduction });
    await tx.payrollItem.update({ where: { id: item.id }, data: { bonus, deduction, note: input.note || null, total } });
    changes.push(`${item.userName}: thưởng ${bonus.toLocaleString("vi-VN")}, giảm trừ ${deduction.toLocaleString("vi-VN")}`);
  }
  if (note !== payroll.note) await tx.payroll.update({ where: { id }, data: { note } });
  const saved = await refreshTotals(tx, id);
  if (changes.length || note !== payroll.note) await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Payroll", entityId: id, description: `Cập nhật bảng lương ${payroll.code}${changes.length ? `: ${changes.join("; ")}` : ""}`.slice(0, 1000) } });
  return saved;
}

export async function finalizePayroll(tx: Prisma.TransactionClient, id: string, userId: string) {
  const payroll = await lockPayroll(tx, id);
  if (payroll.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ chốt được bảng lương tạm tính.");
  const saved = await tx.payroll.update({ where: { id }, data: { status: "FINALIZED", finalizedAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Payroll", entityId: id, description: `Chốt bảng lương ${payroll.code}: ${Number(payroll.totalAmount).toLocaleString("vi-VN")}đ` } });
  return saved;
}

/** Trả phần lương còn lại cho các dòng được chọn (hoặc tất cả). Mỗi nhân viên một phiếu chi "Chi trả lương". */
export async function payPayroll(tx: Prisma.TransactionClient, id: string, input: { fund: CashFund; itemIds: string[] | null; branchId: string | null }, userId: string) {
  const payroll = await lockPayroll(tx, id);
  if (payroll.status !== "FINALIZED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chốt bảng lương trước khi thanh toán.");
  const targets = payroll.items.filter((item) => (!input.itemIds || input.itemIds.includes(item.id)) && Number(item.total) > Number(item.paidAmount));
  if (!targets.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không còn khoản lương nào cần trả.");
  let paid = 0;
  for (const item of targets) {
    const amount = Number(item.total) - Number(item.paidAmount);
    const voucher = await createCashVoucher(tx, { type: "PAYMENT", fund: input.fund, category: PAYROLL_CATEGORY, amount, partnerName: item.userName, note: `Trả lương ${payroll.code} tháng ${payroll.month}`, occurredAt: null }, userId, { branchId: input.branchId });
    await tx.cashVoucher.update({ where: { id: voucher.id }, data: { payrollId: payroll.id } });
    await tx.payrollItem.update({ where: { id: item.id }, data: { paidAmount: item.total } });
    paid += amount;
  }
  const saved = await refreshTotals(tx, id);
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Payroll", entityId: id, description: `Thanh toán lương ${payroll.code}: ${targets.length} nhân viên, ${paid.toLocaleString("vi-VN")}đ` } });
  return saved;
}

export async function cancelPayroll(tx: Prisma.TransactionClient, id: string, userId: string) {
  const payroll = await lockPayroll(tx, id);
  if (payroll.status === "CANCELLED") return payroll;
  if (Number(payroll.paidAmount) > 0) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bảng lương đã trả tiền, không hủy được.");
  const saved = await tx.payroll.update({ where: { id }, data: { status: "CANCELLED" } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "Payroll", entityId: id, description: `Hủy bảng lương ${payroll.code}` } });
  return saved;
}
