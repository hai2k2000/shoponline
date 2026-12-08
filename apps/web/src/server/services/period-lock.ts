import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { periodLockBoundary, vnDateText } from "@/lib/store-settings";

/**
 * Khóa sổ (period lock): when enabled, records created on or before the lock date can no longer be changed,
 * so closed reports stay accurate. Like KiotViet, sales orders are not covered.
 */
export async function assertPeriodOpen(tx: Prisma.TransactionClient, recordDate: Date, recordLabel: string) {
  const setting = await tx.storeSetting.findUnique({ where: { id: "default" }, select: { periodLockEnabled: true, periodLockDate: true } });
  if (!setting?.periodLockEnabled || !setting.periodLockDate) return;
  if (recordDate < periodLockBoundary(setting.periodLockDate)) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", `Đã khóa sổ đến hết ngày ${vnDateText(setting.periodLockDate)}: không thể sửa ${recordLabel} phát sinh trước thời điểm này.`);
  }
}
