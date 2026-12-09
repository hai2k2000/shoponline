import type { PrismaClient } from "@/generated/prisma/client";
import { vnDateFromIso } from "@/lib/store-settings";
import { cashBalanceBefore, cashTotals, fundFromMethod, listCashEntries } from "@/server/services/cash-book-service";

const DAY_MS = 24 * 60 * 60 * 1000;

export const CHANNEL_LABELS: Record<string, string> = { POS: "Tại quầy", WEB: "Website", ADMIN: "Admin" };
export const METHOD_LABELS: Record<string, string> = { CASH: "Tiền mặt", TRANSFER: "Chuyển khoản", BANK_TRANSFER: "Chuyển khoản", CARD: "Thẻ", COD: "COD", DEPOSIT: "Trừ tiền cọc", EXCHANGE: "Trừ tiền hàng đổi" };

/** Báo cáo cuối ngày (KiotViet "Báo cáo cuối ngày"): bán hàng, thu chi, hàng hóa, kho của một ngày (giờ Việt Nam). */
/** branchId filters sales (orders, payments, refunds of those orders); cash book and stock stay shop-wide. */
export async function getEndOfDayReport(db: PrismaClient, dateIso: string, branchId: string | null = null) {
  const gte = vnDateFromIso(dateIso);
  const lt = new Date(gte.getTime() + DAY_MS);
  const day = { gte, lt };

  const [orders, payments, refunds, stockDocs, entries, cashOpening, bankOpening] = await Promise.all([
    db.order.findMany({
      where: { createdAt: day, ...(branchId ? { branchId } : {}) },
      include: { items: { select: { productId: true, productName: true, sku: true, quantity: true, total: true, costPrice: true } }, payments: { select: { amount: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.paymentTransaction.findMany({ where: { createdAt: day, ...(branchId ? { order: { branchId } } : {}) }, select: { amount: true, method: true } }),
    db.refundTransaction.findMany({ where: { createdAt: day, ...(branchId ? { order: { branchId } } : {}) }, select: { amount: true, method: true } }),
    db.stockDocument.findMany({ where: { status: "COMPLETED", completedAt: day }, select: { type: true, totalQuantity: true, totalValue: true } }),
    listCashEntries(db, day),
    cashBalanceBefore(db, gte, "CASH"),
    cashBalanceBefore(db, gte, "BANK"),
  ]);

  const valid = orders.filter((order) => order.orderStatus !== "CANCELLED");
  const cancelled = orders.filter((order) => order.orderStatus === "CANCELLED");
  const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

  const channelMap = new Map<string, { channel: string; orders: number; total: number }>();
  for (const order of valid) {
    const row = channelMap.get(order.channel) || { channel: order.channel, orders: 0, total: 0 };
    row.orders += 1;
    row.total += Number(order.total);
    channelMap.set(order.channel, row);
  }

  const methodMap = new Map<string, number>();
  for (const payment of payments) {
    const key = (payment.method || "CASH").toUpperCase() === "BANK_TRANSFER" ? "TRANSFER" : (payment.method || "CASH").toUpperCase();
    methodMap.set(key, (methodMap.get(key) || 0) + Number(payment.amount));
  }

  const productMap = new Map<string, { name: string; sku: string; quantity: number; revenue: number; cost: number }>();
  for (const order of valid) {
    for (const item of order.items) {
      const key = item.productId || item.productName;
      const row = productMap.get(key) || { name: item.productName, sku: item.sku || "", quantity: 0, revenue: 0, cost: 0 };
      row.quantity += item.quantity;
      row.revenue += Number(item.total);
      row.cost += Number(item.costPrice) * item.quantity;
      productMap.set(key, row);
    }
  }
  const products = [...productMap.values()].sort((left, right) => right.revenue - left.revenue);

  const cashEntries = entries.filter((entry) => entry.fund === "CASH");
  const bankEntries = entries.filter((entry) => entry.fund === "BANK");
  const categoryMap = new Map<string, { category: string; type: string; count: number; amount: number }>();
  for (const entry of entries) {
    if (entry.cancelled) continue;
    const key = `${entry.type}:${entry.category}`;
    const row = categoryMap.get(key) || { category: entry.category, type: entry.type, count: 0, amount: 0 };
    row.count += 1;
    row.amount += entry.amount;
    categoryMap.set(key, row);
  }

  const stockSummary = (type: string) => {
    const rows = stockDocs.filter((doc) => doc.type === type);
    return { count: rows.length, quantity: sum(rows, (row) => row.totalQuantity), value: sum(rows, (row) => Number(row.totalValue)) };
  };

  return {
    date: dateIso,
    sales: {
      orders: valid.length,
      cancelledOrders: cancelled.length,
      cancelledValue: sum(cancelled, (order) => Number(order.total)),
      subtotal: sum(valid, (order) => Number(order.subtotal)),
      discount: sum(valid, (order) => Number(order.discount)),
      shippingFee: sum(valid, (order) => Number(order.shippingFee)),
      otherFees: sum(valid, (order) => Number(order.otherFees)),
      revenue: sum(valid, (order) => Number(order.total)),
      unpaid: sum(valid, (order) => Math.max(0, Number(order.total) - sum(order.payments, (payment) => Number(payment.amount)))),
      byChannel: [...channelMap.values()].sort((left, right) => right.total - left.total),
      byMethod: [...methodMap.entries()].map(([method, amount]) => ({ method, amount })).sort((left, right) => right.amount - left.amount),
      collected: sum(payments.filter((payment) => payment.method !== "DEPOSIT" && payment.method !== "EXCHANGE"), (payment) => Number(payment.amount)),
      refunded: sum(refunds, (refund) => Number(refund.amount)),
      refundedCash: sum(refunds.filter((refund) => fundFromMethod(refund.method) === "CASH"), (refund) => Number(refund.amount)),
    },
    cash: {
      cash: cashTotals(cashEntries, cashOpening),
      bank: cashTotals(bankEntries, bankOpening),
      byCategory: [...categoryMap.values()].sort((left, right) => (left.type === right.type ? right.amount - left.amount : left.type === "RECEIPT" ? -1 : 1)),
    },
    products: {
      rows: products,
      quantity: sum(products, (row) => row.quantity),
      revenue: sum(products, (row) => row.revenue),
      cost: sum(products, (row) => row.cost),
    },
    stock: {
      stocktake: stockSummary("STOCKTAKE"),
      writeOff: stockSummary("WRITE_OFF"),
      supplierReturn: stockSummary("SUPPLIER_RETURN"),
      internalUse: stockSummary("INTERNAL_USE"),
    },
  };
}

export type EndOfDayReport = Awaited<ReturnType<typeof getEndOfDayReport>>;
