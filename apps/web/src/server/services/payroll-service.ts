import type { CashFund, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { vnDateFromIso } from "@/lib/store-settings";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { staffSalesReport } from "@/server/services/staff-service";
import { WORKED_STATUSES } from "@/server/services/work-schedule-service";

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

export function itemTotal(item: { baseSalary: number; commission: number; bonus: number; deduction: number }) {
  return Math.max(0, Math.round(item.baseSalary + item.commission + item.bonus - item.deduction));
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
  commission: number;
};

/** Tính lương tháng từ lịch làm việc, chấm công, thiết lập lương và hoa hồng doanh số. */
export async function computePayrollLines(db: Prisma.TransactionClient, month: string): Promise<PayrollLine[]> {
  const bounds = monthBounds(month);
  const [users, schedules, sales] = await Promise.all([
    db.user.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, salaryType: true, salaryRate: true } }),
    db.workSchedule.findMany({ where: { date: bounds }, select: { userId: true, status: true, workedMinutes: true } }),
    staffSalesReport(db, bounds),
  ]);
  const commission = new Map(sales.map((row) => [row.userId, row.commission]));
  const lines: PayrollLine[] = [];
  for (const user of users) {
    const mine = schedules.filter((row) => row.userId === user.id);
    const worked = mine.filter((row) => WORKED_STATUSES.includes(row.status));
    const workedMinutes = worked.reduce((sum, row) => sum + row.workedMinutes, 0);
    const rate = Number(user.salaryRate);
    const line: PayrollLine = {
      userId: user.id,
      userName: user.name,
      salaryType: user.salaryType,
      salaryRate: rate,
      scheduledShifts: mine.length,
      workedShifts: worked.length,
      workedMinutes,
      baseSalary: baseSalaryOf(user.salaryType, rate, worked.length, workedMinutes),
      commission: commission.get(user.id) || 0,
    };
    if (user.salaryType !== "NONE" || line.commission > 0 || line.scheduledShifts > 0) lines.push(line);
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
    const total = itemTotal({ baseSalary: Number(item.baseSalary), commission: Number(item.commission), bonus, deduction });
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
