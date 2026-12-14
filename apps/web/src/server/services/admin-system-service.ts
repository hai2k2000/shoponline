import bcrypt from "bcryptjs";
import type { Prisma, RecordStatus, UserRole } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { diffChanges } from "@/lib/activity-log";

const blockedPasswords = new Set(["123456", "shoponline@2026", "password", "admin123", "admin123456"]);

export function assertAcceptablePassword(password: string) {
  const normalized = password.trim();
  if (normalized.length < 8) throw new AdminFormError("VALIDATION_ERROR", "Mật khẩu tối thiểu 8 ký tự.");
  if (blockedPasswords.has(normalized.toLowerCase())) {
    throw new AdminFormError("VALIDATION_ERROR", "Không được dùng mật khẩu mặc định hoặc quá dễ đoán.");
  }
}

export async function markNotificationRead(tx: Prisma.TransactionClient, id: string) {
  return tx.notification.updateMany({ where: { id, readAt: null }, data: { readAt: new Date() } });
}

export async function markAllNotificationsRead(tx: Prisma.TransactionClient) {
  return tx.notification.updateMany({ where: { readAt: null }, data: { readAt: new Date() } });
}

export async function createCustomerTimeline(tx: Prisma.TransactionClient, input: { customerId: string; type: "NOTE" | "CALL" | "MESSAGE" | "ORDER" | "SUPPORT"; title: string; note: string | null }, userId: string) {
  return tx.customerTimeline.create({ data: { ...input, createdById: userId } });
}

const storeSettingChangeFields: Record<string, string> = {
  businessType: "Ngành kinh doanh",
  storeName: "Tên cửa hàng",
  logo: "Logo",
  phone: "Số điện thoại",
  email: "Email",
  address: "Địa chỉ",
  shippingFee: "Phí giao hàng mặc định",
  inventoryStrategy: "Chính sách tồn kho",
  bankBin: "Ngân hàng nhận tiền",
  bankAccountNumber: "Số tài khoản",
  bankAccountName: "Tên chủ tài khoản",
  periodLockEnabled: "Khóa sổ",
  periodLockDate: "Ngày khóa sổ",
  loyaltyEnabled: "Tích điểm",
  loyaltyEarnAmount: "Số tiền cho 1 điểm",
  loyaltyPointValue: "Giá trị 1 điểm",
  returnDays: "Thời hạn đổi trả (ngày)",
  allowOrderOutOfStock: "Đặt hàng khi hết tồn",
};

export type StoreSettingInput = Partial<{
  businessType: string | null;
  storeName: string;
  logo: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  shippingFee: number;
  inventoryStrategy: string;
  bankBin: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  periodLockEnabled: boolean;
  periodLockDate: Date | null;
  loyaltyEnabled: boolean;
  loyaltyEarnAmount: number;
  loyaltyPointValue: number;
  returnDays: number | null;
  allowOrderOutOfStock: boolean;
}>;

/** Updates only the fields given, so each settings section can be saved on its own. */
export async function updateStoreSetting(tx: Prisma.TransactionClient, input: StoreSettingInput, userId: string, description = "Cập nhật thông tin cửa hàng") {
  const before = await tx.storeSetting.findUnique({ where: { id: "default" } });
  const setting = await tx.storeSetting.upsert({ where: { id: "default" }, create: { id: "default", ...input }, update: input });
  const fields = Object.fromEntries(Object.entries(storeSettingChangeFields).filter(([field]) => field in input));
  const changes = diffChanges(before, setting, fields);
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "StoreSetting", entityId: setting.id, description, changes: changes.length ? changes : undefined } });
  return setting;
}

export type UserInput = { name: string; email: string; role: UserRole; status: RecordStatus; password?: string; phone?: string | null; commissionPercent?: number; salaryType?: string; salaryRate?: number };

export async function upsertAdminUser(tx: Prisma.TransactionClient, mode: "create" | "update", input: UserInput, adminId: string, id?: string | null) {
  if (mode === "update" && !id) throw new AdminFormError("VALIDATION_ERROR", "Thiếu người dùng cần cập nhật.");
  const existing = await tx.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing && (mode === "create" || existing.id !== id)) throw new AdminFormError("VALIDATION_ERROR", "Email đã tồn tại.");
  if (mode === "create") {
    if (!input.password) throw new AdminFormError("VALIDATION_ERROR", "Thiếu mật khẩu.");
    assertAcceptablePassword(input.password);
    const user = await tx.user.create({ data: { name: input.name, email: input.email, passwordHash: await bcrypt.hash(input.password, 10), role: input.role, status: input.status, phone: input.phone ?? null, commissionPercent: input.commissionPercent ?? 0, salaryType: input.salaryType ?? "NONE", salaryRate: input.salaryRate ?? 0 } });
    await tx.activityLog.create({ data: { userId: adminId, action: "CREATE", entityType: "User", entityId: user.id, description: `Tạo người dùng ${user.email}` } });
    return user;
  }
  const before = await tx.user.findUnique({ where: { id: id! }, select: { name: true, email: true, role: true, status: true, phone: true, commissionPercent: true, salaryType: true, salaryRate: true } });
  const extra = { ...(input.phone !== undefined ? { phone: input.phone } : {}), ...(input.commissionPercent !== undefined ? { commissionPercent: input.commissionPercent } : {}), ...(input.salaryType !== undefined ? { salaryType: input.salaryType } : {}), ...(input.salaryRate !== undefined ? { salaryRate: input.salaryRate } : {}) };
  const user = await tx.user.update({ where: { id: id! }, data: { name: input.name, email: input.email, role: input.role, status: input.status, ...extra } });
  const changes = diffChanges(before, user, { name: "Tên", email: "Email", role: "Vai trò", status: "Trạng thái", phone: "Điện thoại", commissionPercent: "% hoa hồng", salaryType: "Kiểu lương", salaryRate: "Mức lương" });
  await tx.activityLog.create({ data: { userId: adminId, action: "UPDATE", entityType: "User", entityId: user.id, description: `Cập nhật người dùng ${user.email}`, changes: changes.length ? changes : undefined } });
  return user;
}

export async function archiveAdminUser(tx: Prisma.TransactionClient, id: string, adminId: string) {
  if (id === adminId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không thể lưu trữ chính tài khoản đang đăng nhập.");
  const user = await tx.user.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId: adminId, action: "ARCHIVE", entityType: "User", entityId: user.id, description: `Lưu trữ người dùng ${user.email}` } });
  return user;
}

export async function resetAdminUserPassword(tx: Prisma.TransactionClient, id: string, password: string, adminId: string) {
  assertAcceptablePassword(password);
  const user = await tx.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10) } });
  await tx.activityLog.create({ data: { userId: adminId, action: "RESET_PASSWORD", entityType: "User", entityId: user.id, description: `Reset mật khẩu ${user.email}` } });
  return user;
}
