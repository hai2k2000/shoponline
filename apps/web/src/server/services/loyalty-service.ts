import type { PointTransactionType, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/**
 * Tích điểm kiểu KiotViet: mỗi `loyaltyEarnAmount` đồng trên đơn hoàn thành = 1 điểm,
 * 1 điểm đổi được `loyaltyPointValue` đồng khi thanh toán. Mọi thay đổi điểm đều có PointTransaction.
 */

export type LoyaltySettings = { enabled: boolean; earnAmount: number; pointValue: number };

export async function loyaltySettings(tx: Prisma.TransactionClient): Promise<LoyaltySettings> {
  const setting = await tx.storeSetting.findUnique({ where: { id: "default" }, select: { loyaltyEnabled: true, loyaltyEarnAmount: true, loyaltyPointValue: true } });
  return { enabled: Boolean(setting?.loyaltyEnabled), earnAmount: Math.max(1, setting?.loyaltyEarnAmount || 10000), pointValue: Math.max(1, setting?.loyaltyPointValue || 100) };
}

async function lockCustomer(tx: Prisma.TransactionClient, customerId: string) {
  const rows = await tx.$queryRaw<Array<{ points: number }>>`SELECT points FROM "Customer" WHERE id = ${customerId} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy khách hàng.");
  return rows[0].points;
}

async function changePoints(tx: Prisma.TransactionClient, customerId: string, delta: number, type: PointTransactionType, note: string, userId: string | null, orderId: string | null = null) {
  const current = await lockCustomer(tx, customerId);
  const balanceAfter = current + delta;
  if (balanceAfter < 0) throw new AdminFormError("BUSINESS_RULE_ERROR", `Khách chỉ còn ${current} điểm.`);
  await tx.customer.update({ where: { id: customerId }, data: { points: balanceAfter } });
  await tx.pointTransaction.create({ data: { customerId, orderId, type, points: delta, balanceAfter, note, createdById: userId } });
  return balanceAfter;
}

/** Points earned for an amount (shipping excluded by the caller). */
export function pointsFor(amount: number, settings: LoyaltySettings) {
  return settings.enabled ? Math.max(0, Math.floor(amount / settings.earnAmount)) : 0;
}

/** Spend points at checkout; returns the money value. */
export async function redeemPoints(tx: Prisma.TransactionClient, customerId: string, points: number, orderCode: string, userId: string, settings: LoyaltySettings) {
  if (!settings.enabled) throw new AdminFormError("BUSINESS_RULE_ERROR", "Cửa hàng chưa bật tích điểm.");
  if (!Number.isInteger(points) || points <= 0) throw new AdminFormError("VALIDATION_ERROR", "Số điểm dùng không hợp lệ.");
  await changePoints(tx, customerId, -points, "REDEEM", `Đổi điểm đơn ${orderCode}`, userId);
  return points * settings.pointValue;
}

/** Give points for a completed order (once). */
export async function earnOrderPoints(tx: Prisma.TransactionClient, order: { id: string; orderCode: string; customerId: string | null; total: unknown; shippingFee: unknown; otherFees?: unknown; pointsEarned: number }, userId: string | null) {
  if (!order.customerId || order.pointsEarned > 0) return 0;
  const settings = await loyaltySettings(tx);
  const points = pointsFor(Number(order.total) - Number(order.shippingFee) - Number(order.otherFees || 0), settings);
  if (!points) return 0;
  await changePoints(tx, order.customerId, points, "EARN", `Tích điểm đơn ${order.orderCode}`, userId, order.id);
  await tx.order.update({ where: { id: order.id }, data: { pointsEarned: points } });
  return points;
}

/** Order returned/cancelled after completion: take back earned points (as far as the balance allows) and refund used points. */
export async function reverseOrderPoints(tx: Prisma.TransactionClient, order: { id: string; orderCode: string; customerId: string | null; pointsEarned: number; pointsUsed: number }, userId: string | null) {
  if (!order.customerId || (!order.pointsEarned && !order.pointsUsed)) return;
  const balance = await lockCustomer(tx, order.customerId);
  const takeBack = Math.min(balance + order.pointsUsed, order.pointsEarned);
  const delta = order.pointsUsed - takeBack;
  if (delta !== 0) await changePoints(tx, order.customerId, delta, "REVERSE", `Hoàn điểm do trả đơn ${order.orderCode}`, userId, order.id);
  await tx.order.update({ where: { id: order.id }, data: { pointsEarned: 0, pointsUsed: 0 } });
}

/** Trả một phần hóa đơn: thu lại số điểm tương ứng với giá trị hàng trả (không vượt điểm đã tích của đơn và số dư hiện có). */
export async function takeBackReturnPoints(tx: Prisma.TransactionClient, order: { id: string; orderCode: string; customerId: string | null; pointsEarned: number }, returnedValue: number, userId: string | null) {
  if (!order.customerId || order.pointsEarned <= 0 || returnedValue <= 0) return 0;
  const settings = await loyaltySettings(tx);
  const balance = await lockCustomer(tx, order.customerId);
  const points = Math.min(order.pointsEarned, Math.floor(returnedValue / settings.earnAmount), balance);
  if (points <= 0) return 0;
  await changePoints(tx, order.customerId, -points, "REVERSE", `Thu lại điểm do trả hàng đơn ${order.orderCode}`, userId, order.id);
  await tx.order.update({ where: { id: order.id }, data: { pointsEarned: { decrement: points } } });
  return points;
}

/** Manual adjustment from the customer screen. */
export async function adjustCustomerPoints(tx: Prisma.TransactionClient, customerId: string, delta: number, note: string, userId: string) {
  if (!Number.isInteger(delta) || delta === 0) throw new AdminFormError("VALIDATION_ERROR", "Số điểm điều chỉnh phải khác 0.");
  const balance = await changePoints(tx, customerId, delta, "ADJUST", note || "Điều chỉnh điểm", userId);
  await tx.activityLog.create({ data: { userId, action: "ADJUST_POINTS", entityType: "Customer", entityId: customerId, description: `Điều chỉnh ${delta > 0 ? "+" : ""}${delta} điểm, còn ${balance} điểm` } });
  return balance;
}
