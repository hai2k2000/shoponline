import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { vnDateFromIso } from "@/lib/store-settings";

const vnd = (value: number) => `${Math.round(value).toLocaleString("vi-VN")}đ`;

export type PayrollSettingInput = { lateFine: number; earlyFine: number; overtimeMultiplier: number; overtimeMinMinutes: number; standardMonthHours: number };

/** Thiết lập lương chung: phạt đi muộn/về sớm, hệ số làm thêm giờ, giờ công chuẩn tháng. */
export async function savePayrollSettings(tx: Prisma.TransactionClient, input: PayrollSettingInput, userId: string) {
  if (input.lateFine < 0 || input.earlyFine < 0 || input.lateFine > 100_000_000 || input.earlyFine > 100_000_000) throw new AdminFormError("VALIDATION_ERROR", "Tiền phạt không hợp lệ.");
  if (!(input.overtimeMultiplier >= 1 && input.overtimeMultiplier <= 5)) throw new AdminFormError("VALIDATION_ERROR", "Hệ số làm thêm giờ từ 1 đến 5.");
  if (!Number.isInteger(input.overtimeMinMinutes) || input.overtimeMinMinutes < 0 || input.overtimeMinMinutes > 240) throw new AdminFormError("VALIDATION_ERROR", "Số phút tối thiểu làm thêm từ 0 đến 240.");
  if (!Number.isInteger(input.standardMonthHours) || input.standardMonthHours < 1 || input.standardMonthHours > 400) throw new AdminFormError("VALIDATION_ERROR", "Giờ công chuẩn tháng từ 1 đến 400.");
  const data = { lateFine: Math.round(input.lateFine), earlyFine: Math.round(input.earlyFine), overtimeMultiplier: Math.round(input.overtimeMultiplier * 100) / 100, overtimeMinMinutes: input.overtimeMinMinutes, standardMonthHours: input.standardMonthHours };
  await tx.payrollSetting.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "PayrollSetting", entityId: "default", description: `Thiết lập lương: phạt đi muộn ${vnd(data.lateFine)}/lần, về sớm ${vnd(data.earlyFine)}/lần, làm thêm ×${data.overtimeMultiplier} từ ${data.overtimeMinMinutes} phút, ${data.standardMonthHours} giờ công/tháng` } });
  return { ok: true };
}

export async function saveHoliday(tx: Prisma.TransactionClient, input: { id: string | null; date: string; name: string; multiplier: number }, userId: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new AdminFormError("VALIDATION_ERROR", "Ngày lễ không hợp lệ.");
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên ngày lễ.");
  if (!(input.multiplier >= 1 && input.multiplier <= 5)) throw new AdminFormError("VALIDATION_ERROR", "Hệ số ngày lễ từ 1 đến 5.");
  const date = vnDateFromIso(input.date);
  const clash = await tx.holiday.findUnique({ where: { date }, select: { id: true } });
  if (clash && clash.id !== input.id) throw new AdminFormError("BUSINESS_RULE_ERROR", "Ngày này đã có trong danh sách ngày lễ.");
  const data = { date, name, multiplier: Math.round(input.multiplier * 100) / 100 };
  const row = input.id ? await tx.holiday.update({ where: { id: input.id }, data }) : await tx.holiday.create({ data });
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "Holiday", entityId: row.id, description: `${input.id ? "Sửa" : "Thêm"} ngày lễ ${input.date} ${name} ×${data.multiplier}` } });
  return { id: row.id };
}

export async function deleteHoliday(tx: Prisma.TransactionClient, id: string, userId: string) {
  const row = await tx.holiday.findUnique({ where: { id } });
  if (!row) throw new AdminFormError("NOT_FOUND", "Không tìm thấy ngày lễ.");
  await tx.holiday.delete({ where: { id } });
  await tx.activityLog.create({ data: { userId, action: "DELETE", entityType: "Holiday", entityId: id, description: `Xóa ngày lễ ${row.name}` } });
  return { id };
}

export type SalaryComponentInput = { id: string | null; userId: string; kind: "ALLOWANCE" | "DEDUCTION"; name: string; amount: number; per: "MONTH" | "WORKDAY" };

/** Phụ cấp / giảm trừ cố định của một nhân viên. */
export async function saveSalaryComponent(tx: Prisma.TransactionClient, input: SalaryComponentInput, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên khoản phụ cấp/giảm trừ.");
  if (!(input.amount > 0) || input.amount > 1_000_000_000) throw new AdminFormError("VALIDATION_ERROR", "Số tiền phải lớn hơn 0.");
  const user = await tx.user.findUnique({ where: { id: input.userId }, select: { name: true, status: true } });
  if (!user || user.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy nhân viên.");
  const data = { userId: input.userId, kind: input.kind, name, amount: Math.round(input.amount), per: input.per };
  if (input.id) {
    const current = await tx.salaryComponent.findUnique({ where: { id: input.id } });
    if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy khoản phụ cấp/giảm trừ.");
  }
  const row = input.id ? await tx.salaryComponent.update({ where: { id: input.id }, data }) : await tx.salaryComponent.create({ data });
  const label = input.kind === "ALLOWANCE" ? "phụ cấp" : "giảm trừ";
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "SalaryComponent", entityId: row.id, description: `${input.id ? "Sửa" : "Thêm"} ${label} ${name} cho ${user.name}: ${vnd(data.amount)}/${input.per === "WORKDAY" ? "ngày công" : "tháng"}` } });
  return { id: row.id };
}

export async function archiveSalaryComponent(tx: Prisma.TransactionClient, id: string, userId: string) {
  const row = await tx.salaryComponent.findUnique({ where: { id }, include: { user: { select: { name: true } } } });
  if (!row || row.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy khoản phụ cấp/giảm trừ.");
  await tx.salaryComponent.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "DELETE", entityType: "SalaryComponent", entityId: id, description: `Xóa ${row.kind === "ALLOWANCE" ? "phụ cấp" : "giảm trừ"} ${row.name} của ${row.user.name}` } });
  return { id };
}
