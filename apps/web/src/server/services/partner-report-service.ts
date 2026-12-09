import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { Bounds } from "@/server/services/kv-report-service";

/**
 * Báo cáo khách hàng và nhà cung cấp (kiểu KiotViet).
 * - Bán hàng theo khách: đơn COMPLETED/RETURNED theo ngày tạo đơn; doanh thu = tiền hàng − giảm giá;
 *   trả hàng = tiền hoàn cho khách theo ngày hoàn.
 * - Nhập hàng theo NCC: phiếu nhập RECEIVED theo ngày nhập kho; trả hàng nhập = phiếu SUPPLIER_RETURN đã hoàn thành.
 * - Công nợ: tính lại từ sổ sách. Ghi nợ theo ngày tạo công nợ, thanh toán theo phiếu thu/chi gắn công nợ
 *   (bỏ phiếu đã hủy). Phần đã trả nhập tay không có phiếu, và phần còn lại khi đóng công nợ, là "Điều chỉnh"
 *   tại thời điểm cập nhật công nợ. Nợ cuối kỳ của hôm nay luôn bằng số còn phải thu/trả trên màn hình công nợ.
 */

type Db = PrismaClient | Prisma.TransactionClient;

const inRange = (date: Date, bounds: Bounds) => (!bounds.gte || date >= bounds.gte) && (!bounds.lt || date < bounds.lt);
const beforeRange = (date: Date, bounds: Bounds) => Boolean(bounds.gte && date < bounds.gte);
const round = (value: number) => Math.round(value);
const WALK_IN = "__walk_in__";

// ---------------------------------------------------------------- Khách hàng

export type CustomerSalesRow = { customerId: string; name: string; phone: string; orders: number; revenue: number; returns: number; netRevenue: number };

export async function customerSalesReport(db: Db, bounds: Bounds, branchId: string | null) {
  const branch = branchId ? { branchId } : {};
  const [orders, refunds] = await Promise.all([
    db.order.findMany({
      where: { orderStatus: { in: ["COMPLETED", "RETURNED"] }, createdAt: bounds, ...branch },
      select: { customerId: true, subtotal: true, discount: true, customer: { select: { name: true, phone: true } } },
    }),
    db.refundTransaction.findMany({
      where: { createdAt: bounds, ...(branchId ? { order: { branchId } } : {}) },
      select: { amount: true, order: { select: { customerId: true, customer: { select: { name: true, phone: true } } } } },
    }),
  ]);
  const rows = new Map<string, CustomerSalesRow>();
  const row = (customerId: string | null, customer: { name: string; phone: string | null } | null) => {
    const key = customerId || WALK_IN;
    const current = rows.get(key) || { customerId: customerId || "", name: customer?.name || "Khách lẻ", phone: customer?.phone || "", orders: 0, revenue: 0, returns: 0, netRevenue: 0 };
    rows.set(key, current);
    return current;
  };
  for (const order of orders) {
    const current = row(order.customerId, order.customer);
    current.orders += 1;
    current.revenue += Math.max(0, Number(order.subtotal) - Number(order.discount));
  }
  for (const refund of refunds) row(refund.order.customerId, refund.order.customer).returns += Number(refund.amount);
  return [...rows.values()]
    .map((item) => ({ ...item, revenue: round(item.revenue), returns: round(item.returns), netRevenue: round(item.revenue - item.returns) }))
    .sort((left, right) => right.netRevenue - left.netRevenue);
}

export type PartnerGoodsRow = { partnerId: string; partner: string; productId: string; sku: string; product: string; quantity: number; returnedQuantity: number; value: number; returnedValue: number; netValue: number };

/** Hàng hóa theo khách: số lượng mua, số lượng trả (đơn RETURNED) và tiền hàng sau giảm giá. */
export async function customerGoodsReport(db: Db, bounds: Bounds, branchId: string | null) {
  const orders = await db.order.findMany({
    where: { orderStatus: { in: ["COMPLETED", "RETURNED"] }, createdAt: bounds, ...(branchId ? { branchId } : {}) },
    select: { orderStatus: true, subtotal: true, discount: true, customerId: true, customer: { select: { name: true } }, items: { select: { productId: true, productName: true, sku: true, quantity: true, total: true } } },
  });
  const rows = new Map<string, PartnerGoodsRow>();
  for (const order of orders) {
    const ratio = Number(order.subtotal) > 0 ? Math.max(0, Number(order.subtotal) - Number(order.discount)) / Number(order.subtotal) : 1;
    const partnerId = order.customerId || WALK_IN;
    for (const item of order.items) {
      const key = `${partnerId}|${item.productId || item.productName}`;
      const current = rows.get(key) || { partnerId: order.customerId || "", partner: order.customer?.name || "Khách lẻ", productId: item.productId || "", sku: item.sku || "", product: item.productName, quantity: 0, returnedQuantity: 0, value: 0, returnedValue: 0, netValue: 0 };
      const value = Number(item.total) * ratio;
      current.quantity += item.quantity;
      current.value += value;
      if (order.orderStatus === "RETURNED") {
        current.returnedQuantity += item.quantity;
        current.returnedValue += value;
      }
      rows.set(key, current);
    }
  }
  return finishGoods(rows);
}

function finishGoods(rows: Map<string, PartnerGoodsRow>) {
  return [...rows.values()]
    .map((item) => ({ ...item, value: round(item.value), returnedValue: round(item.returnedValue), netValue: round(item.value - item.returnedValue) }))
    .sort((left, right) => left.partner.localeCompare(right.partner, "vi") || right.netValue - left.netValue);
}

// ---------------------------------------------------------------- Nhà cung cấp

export type SupplierPurchaseRow = { supplierId: string; name: string; phone: string; receipts: number; purchaseValue: number; returnDocs: number; returnValue: number; netValue: number };

export async function supplierPurchaseReport(db: Db, bounds: Bounds, branchId: string | null) {
  const branch = branchId ? { branchId } : {};
  const [purchases, returns] = await Promise.all([
    db.purchaseOrder.findMany({ where: { status: "RECEIVED", receivedAt: bounds, ...branch }, select: { supplierId: true, total: true, supplier: { select: { name: true, phone: true } } } }),
    db.stockDocument.findMany({ where: { type: "SUPPLIER_RETURN", status: "COMPLETED", completedAt: bounds, ...branch }, select: { supplierId: true, totalValue: true, supplier: { select: { name: true, phone: true } } } }),
  ]);
  const rows = new Map<string, SupplierPurchaseRow>();
  const row = (supplierId: string | null, supplier: { name: string; phone: string | null } | null) => {
    const key = supplierId || WALK_IN;
    const current = rows.get(key) || { supplierId: supplierId || "", name: supplier?.name || "Không có NCC", phone: supplier?.phone || "", receipts: 0, purchaseValue: 0, returnDocs: 0, returnValue: 0, netValue: 0 };
    rows.set(key, current);
    return current;
  };
  for (const purchase of purchases) {
    const current = row(purchase.supplierId, purchase.supplier);
    current.receipts += 1;
    current.purchaseValue += Number(purchase.total);
  }
  for (const doc of returns) {
    const current = row(doc.supplierId, doc.supplier);
    current.returnDocs += 1;
    current.returnValue += Number(doc.totalValue);
  }
  return [...rows.values()]
    .map((item) => ({ ...item, purchaseValue: round(item.purchaseValue), returnValue: round(item.returnValue), netValue: round(item.purchaseValue - item.returnValue) }))
    .sort((left, right) => right.netValue - left.netValue);
}

/** Hàng nhập theo NCC: số lượng và giá trị nhập (phiếu nhập đã nhập kho), trừ hàng trả NCC. */
export async function supplierGoodsReport(db: Db, bounds: Bounds, branchId: string | null) {
  const branch = branchId ? { branchId } : {};
  const [purchases, returns] = await Promise.all([
    db.purchaseOrder.findMany({ where: { status: "RECEIVED", receivedAt: bounds, ...branch }, select: { supplierId: true, supplier: { select: { name: true } }, items: { select: { productId: true, productName: true, sku: true, quantity: true, total: true } } } }),
    db.stockDocument.findMany({ where: { type: "SUPPLIER_RETURN", status: "COMPLETED", completedAt: bounds, ...branch }, select: { supplierId: true, supplier: { select: { name: true } }, items: { select: { productId: true, productName: true, sku: true, quantity: true, total: true } } } }),
  ]);
  const rows = new Map<string, PartnerGoodsRow>();
  const row = (supplierId: string | null, supplier: { name: string } | null, item: { productId: string; productName: string; sku: string | null }) => {
    const key = `${supplierId || WALK_IN}|${item.productId}`;
    const current = rows.get(key) || { partnerId: supplierId || "", partner: supplier?.name || "Không có NCC", productId: item.productId, sku: item.sku || "", product: item.productName, quantity: 0, returnedQuantity: 0, value: 0, returnedValue: 0, netValue: 0 };
    rows.set(key, current);
    return current;
  };
  for (const purchase of purchases) {
    for (const item of purchase.items) {
      const current = row(purchase.supplierId, purchase.supplier, item);
      current.quantity += item.quantity;
      current.value += Number(item.total);
    }
  }
  for (const doc of returns) {
    for (const item of doc.items) {
      const current = row(doc.supplierId, doc.supplier, item);
      current.returnedQuantity += item.quantity;
      current.returnedValue += Number(item.total);
    }
  }
  return finishGoods(rows);
}

// ---------------------------------------------------------------- Công nợ

export type DebtLedgerRow = { partnerId: string; name: string; phone: string; opening: number; added: number; paid: number; adjusted: number; closing: number };

/** Nợ đầu kỳ, ghi nợ, thanh toán, điều chỉnh và nợ cuối kỳ theo khách hàng (CUSTOMER) hoặc nhà cung cấp (SUPPLIER). */
export async function debtLedgerReport(db: Db, bounds: Bounds, type: "CUSTOMER" | "SUPPLIER") {
  const debts = await db.debt.findMany({
    where: { type, ...(bounds.lt ? { createdAt: { lt: bounds.lt } } : {}) },
    select: {
      id: true,
      amount: true,
      paidAmount: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      customerId: true,
      supplierId: true,
      customer: { select: { name: true, phone: true } },
      supplier: { select: { name: true, phone: true } },
    },
  });
  const vouchers = debts.length
    ? await db.cashVoucher.findMany({ where: { debtId: { in: debts.map((item) => item.id) }, cancelledAt: null }, select: { debtId: true, amount: true, occurredAt: true } })
    : [];
  const byDebt = new Map<string, Array<{ amount: number; occurredAt: Date }>>();
  for (const voucher of vouchers) {
    const list = byDebt.get(voucher.debtId!) || [];
    list.push({ amount: Number(voucher.amount), occurredAt: voucher.occurredAt });
    byDebt.set(voucher.debtId!, list);
  }

  const rows = new Map<string, DebtLedgerRow>();
  for (const debt of debts) {
    const partnerId = (type === "CUSTOMER" ? debt.customerId : debt.supplierId) || WALK_IN;
    const party = type === "CUSTOMER" ? debt.customer : debt.supplier;
    const current = rows.get(partnerId) || { partnerId: partnerId === WALK_IN ? "" : partnerId, name: party?.name || "Không xác định", phone: party?.phone || "", opening: 0, added: 0, paid: 0, adjusted: 0, closing: 0 };
    rows.set(partnerId, current);
    const amount = Number(debt.amount);
    const payments = byDebt.get(debt.id) || [];
    // Ghi nợ
    if (beforeRange(debt.createdAt, bounds)) current.opening += amount;
    else if (inRange(debt.createdAt, bounds)) current.added += amount;
    // Thanh toán qua phiếu thu/chi
    let voucherTotal = 0;
    for (const payment of payments) {
      voucherTotal += payment.amount;
      if (beforeRange(payment.occurredAt, bounds)) current.opening -= payment.amount;
      else if (inRange(payment.occurredAt, bounds)) current.paid += payment.amount;
    }
    // Điều chỉnh: phần đã trả nhập tay (không có phiếu) và phần xóa khi đóng công nợ
    const manualPaid = Number(debt.paidAmount) - voucherTotal;
    const writeOff = debt.status === "CLOSED" ? amount - Number(debt.paidAmount) : 0;
    const adjustment = manualPaid + writeOff;
    if (adjustment !== 0) {
      if (beforeRange(debt.updatedAt, bounds)) current.opening -= adjustment;
      else if (inRange(debt.updatedAt, bounds)) current.adjusted += adjustment;
    }
  }
  return [...rows.values()]
    .map((item) => ({ ...item, opening: round(item.opening), added: round(item.added), paid: round(item.paid), adjusted: round(item.adjusted), closing: round(item.opening + item.added - item.paid - item.adjusted) }))
    .filter((item) => item.opening || item.added || item.paid || item.adjusted || item.closing)
    .sort((left, right) => right.closing - left.closing);
}
