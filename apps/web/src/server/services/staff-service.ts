import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/* ------------------------------------------------------------------ */
/* Ca làm việc (thu ngân)                                              */
/* ------------------------------------------------------------------ */

export type ShiftSummary = {
  orders: number;
  revenue: number;
  byMethod: Record<string, number>;
  cashIn: number;
  cashOut: number;
  cashRefunds: number;
};

export async function currentShift(db: Prisma.TransactionClient, userId: string) {
  return db.cashierShift.findFirst({ where: { userId, status: "OPEN" }, orderBy: { openedAt: "desc" } });
}

export async function openShift(tx: Prisma.TransactionClient, userId: string, openingCash: number, note: string | null, branchId: string | null = null) {
  // Serialise per user so two tabs cannot open two shifts.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shift:${userId}`}))`;
  const open = await currentShift(tx, userId);
  if (open) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bạn đang có ca chưa kết. Kết ca cũ trước khi mở ca mới.");
  if (!(openingCash >= 0)) throw new AdminFormError("VALIDATION_ERROR", "Tiền đầu ca không hợp lệ.");
  const shift = await tx.cashierShift.create({ data: { userId, openingCash: Math.round(openingCash), note, branchId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "CashierShift", entityId: shift.id, description: `Mở ca, tiền đầu ca ${Math.round(openingCash)}` } });
  return shift;
}

/** Live numbers of a shift: money this cashier took in or paid out in cash between open and `until`. */
export async function shiftSummary(db: Prisma.TransactionClient, shift: { id: string; userId: string; openedAt: Date; openingCash: Prisma.Decimal | number }, until: Date) {
  const range = { gte: shift.openedAt, lte: until };
  const [orders, payments, refunds, vouchers] = await Promise.all([
    db.order.findMany({ where: { shiftId: shift.id, orderStatus: { not: "CANCELLED" } }, select: { total: true } }),
    db.paymentTransaction.findMany({ where: { receivedById: shift.userId, createdAt: range }, select: { amount: true, method: true } }),
    db.refundTransaction.findMany({ where: { refundedById: shift.userId, createdAt: range, method: "CASH" }, select: { amount: true } }),
    db.cashVoucher.findMany({ where: { createdById: shift.userId, fund: "CASH", cancelledAt: null, occurredAt: range }, select: { amount: true, type: true } }),
  ]);
  const byMethod: Record<string, number> = {};
  for (const payment of payments) byMethod[payment.method] = (byMethod[payment.method] || 0) + Number(payment.amount);
  const voucherIn = vouchers.filter((v) => v.type === "RECEIPT").reduce((sum, v) => sum + Number(v.amount), 0);
  const voucherOut = vouchers.filter((v) => v.type === "PAYMENT").reduce((sum, v) => sum + Number(v.amount), 0);
  const cashRefunds = refunds.reduce((sum, r) => sum + Number(r.amount), 0);
  const summary: ShiftSummary = {
    orders: orders.length,
    revenue: orders.reduce((sum, order) => sum + Number(order.total), 0),
    byMethod,
    cashIn: (byMethod.CASH || 0) + voucherIn,
    cashOut: voucherOut + cashRefunds,
    cashRefunds,
  };
  const expectedCash = Number(shift.openingCash) + summary.cashIn - summary.cashOut;
  return { summary, expectedCash };
}

export async function closeShift(tx: Prisma.TransactionClient, shiftId: string, countedCash: number, note: string | null, actor: { id: string; canCloseOthers: boolean }) {
  const shift = await tx.cashierShift.findUnique({ where: { id: shiftId }, include: { user: { select: { name: true } } } });
  if (!shift) throw new AdminFormError("NOT_FOUND", "Không tìm thấy ca.");
  if (shift.userId !== actor.id && !actor.canCloseOthers) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bạn chỉ được kết ca của mình.");
  if (shift.status !== "OPEN") throw new AdminFormError("BUSINESS_RULE_ERROR", "Ca này đã kết.");
  if (!(countedCash >= 0)) throw new AdminFormError("VALIDATION_ERROR", "Tiền mặt thực tế không hợp lệ.");
  const closedAt = new Date();
  const { summary, expectedCash } = await shiftSummary(tx, shift, closedAt);
  const updated = await tx.cashierShift.updateMany({
    where: { id: shiftId, status: "OPEN" },
    data: { status: "CLOSED", closedAt, expectedCash, countedCash: Math.round(countedCash), summary, note: note ?? shift.note, closedById: actor.id },
  });
  if (!updated.count) throw new AdminFormError("BUSINESS_RULE_ERROR", "Ca này đã kết.");
  const diff = Math.round(countedCash) - expectedCash;
  await tx.activityLog.create({
    data: { userId: actor.id, action: "UPDATE", entityType: "CashierShift", entityId: shiftId, description: `Kết ca của ${shift.user.name}: hệ thống ${expectedCash}, thực tế ${Math.round(countedCash)}, chênh lệch ${diff}` },
  });
  return { id: shiftId, expectedCash, countedCash: Math.round(countedCash), difference: diff, summary };
}

/* ------------------------------------------------------------------ */
/* Doanh số và hoa hồng nhân viên                                      */
/* ------------------------------------------------------------------ */

export type StaffSalesRow = {
  userId: string;
  name: string;
  role: string;
  commissionPercent: number;
  orders: number;
  grossSales: number;
  returns: number;
  netSales: number;
  commission: number;
};

/**
 * Doanh số theo nhân viên bán trong khoảng thời gian (theo ngày tạo đơn).
 * Doanh thu thuần = tổng tiền hàng − giảm giá của đơn hoàn thành (không tính phí giao),
 * trừ tiền đã hoàn cho khách trong cùng kỳ của các đơn đó. Hoa hồng = thuần × % của nhân viên.
 */
export async function staffSalesReport(db: Prisma.TransactionClient, bounds: { gte?: Date; lt?: Date }, branchId: string | null = null): Promise<StaffSalesRow[]> {
  const [users, orders] = await Promise.all([
    db.user.findMany({ where: { status: { not: "ARCHIVED" } }, select: { id: true, name: true, role: true, commissionPercent: true } }),
    db.order.findMany({
      where: { sellerId: { not: null }, orderStatus: { in: ["COMPLETED", "RETURNED"] }, createdAt: bounds, ...(branchId ? { branchId } : {}) },
      select: { sellerId: true, subtotal: true, discount: true, refunds: { select: { amount: true } } },
    }),
  ]);
  const rows = new Map<string, StaffSalesRow>(users.map((user) => [user.id, { userId: user.id, name: user.name, role: user.role, commissionPercent: Number(user.commissionPercent), orders: 0, grossSales: 0, returns: 0, netSales: 0, commission: 0 }]));
  for (const order of orders) {
    const row = rows.get(order.sellerId!);
    if (!row) continue;
    row.orders += 1;
    row.grossSales += Math.max(0, Number(order.subtotal) - Number(order.discount));
    row.returns += order.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0);
  }
  for (const row of rows.values()) {
    row.netSales = Math.max(0, row.grossSales - row.returns);
    row.commission = Math.round((row.netSales * row.commissionPercent) / 100);
  }
  return [...rows.values()].sort((a, b) => b.netSales - a.netSales || a.name.localeCompare(b.name, "vi"));
}
