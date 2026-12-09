import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { lineCommission, ruleFor } from "@/server/services/commission-service";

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
  /** Bảng hoa hồng đang áp dụng (null = % trên doanh thu thuần). */
  commissionTable: string | null;
  orders: number;
  grossSales: number;
  returns: number;
  netSales: number;
  commission: number;
};

/**
 * Doanh số theo nhân viên bán trong khoảng thời gian (theo ngày tạo đơn).
 * Doanh thu thuần = tổng tiền hàng − giảm giá của đơn hoàn thành (không tính phí giao, thu khác),
 * trừ tiền đã hoàn cho khách của các đơn đó.
 * Hoa hồng: nhân viên có bảng hoa hồng thì tính từng dòng hàng (theo hàng, rồi nhóm hàng, còn lại theo % của nhân viên),
 * giảm theo tỷ lệ tiền đã hoàn của đơn; không có bảng thì = thuần × % của nhân viên.
 */
export async function staffSalesReport(db: Prisma.TransactionClient, bounds: { gte?: Date; lt?: Date }, branchId: string | null = null): Promise<StaffSalesRow[]> {
  const [users, orders] = await Promise.all([
    db.user.findMany({
      where: { status: { not: "ARCHIVED" } },
      select: { id: true, name: true, role: true, commissionPercent: true, commissionTable: { select: { name: true, status: true, lines: { select: { productId: true, categoryId: true, kind: true, value: true } } } } },
    }),
    db.order.findMany({
      where: { sellerId: { not: null }, orderStatus: { in: ["COMPLETED", "RETURNED"] }, createdAt: bounds, ...(branchId ? { branchId } : {}) },
      select: { sellerId: true, subtotal: true, discount: true, refunds: { select: { amount: true } }, items: { select: { productId: true, quantity: true, total: true } } },
    }),
  ]);
  const rules = new Map(users.filter((user) => user.commissionTable?.status === "ACTIVE").map((user) => [user.id, user.commissionTable!.lines.map((line) => ({ productId: line.productId, categoryId: line.categoryId, kind: line.kind, value: Number(line.value) }))]));
  const productIds = rules.size ? [...new Set(orders.filter((order) => rules.has(order.sellerId!)).flatMap((order) => order.items.flatMap((item) => (item.productId ? [item.productId] : []))))] : [];
  const categoryOf = new Map((productIds.length ? await db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, categoryId: true } }) : []).map((product) => [product.id, product.categoryId]));
  const rows = new Map<string, StaffSalesRow & { tableCommission: number }>(users.map((user) => [user.id, {
    userId: user.id,
    name: user.name,
    role: user.role,
    commissionPercent: Number(user.commissionPercent),
    commissionTable: rules.has(user.id) ? user.commissionTable!.name : null,
    orders: 0,
    grossSales: 0,
    returns: 0,
    netSales: 0,
    commission: 0,
    tableCommission: 0,
  }]));
  for (const order of orders) {
    const row = rows.get(order.sellerId!);
    if (!row) continue;
    const subtotal = Number(order.subtotal);
    const net = Math.max(0, subtotal - Number(order.discount));
    const refunded = order.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0);
    row.orders += 1;
    row.grossSales += net;
    row.returns += refunded;
    const userRules = rules.get(row.userId);
    if (!userRules) continue;
    const share = subtotal > 0 ? net / subtotal : 0;
    const kept = net > 0 ? Math.max(0, 1 - refunded / net) : 0;
    for (const item of order.items) {
      const rule = item.productId ? ruleFor(userRules, item.productId, categoryOf.get(item.productId) ?? null) : null;
      row.tableCommission += lineCommission(rule, row.commissionPercent, Number(item.total) * share, item.quantity) * kept;
    }
  }
  for (const row of rows.values()) {
    row.netSales = Math.max(0, row.grossSales - row.returns);
    row.commission = Math.round(rules.has(row.userId) ? row.tableCommission : (row.netSales * row.commissionPercent) / 100);
  }
  return [...rows.values()].map((row) => {
    const { tableCommission, ...rest } = row;
    void tableCommission;
    return rest;
  }).sort((a, b) => b.netSales - a.netSales || a.name.localeCompare(b.name, "vi"));
}

