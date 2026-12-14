import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { branchQuantityOf, defaultBranchId } from "@/server/services/inventory-service";

/**
 * Báo cáo kiểu KiotViet (bán hàng, hàng hóa, kênh bán, tài chính).
 * Quy ước chung (giống Báo cáo nhân viên):
 * - Hóa đơn bán = đơn COMPLETED hoặc RETURNED, tính theo ngày tạo đơn (giờ Việt Nam).
 * - Doanh thu = tiền hàng − giảm giá hóa đơn (không gồm phí giao hàng).
 * - Trả hàng = tiền hoàn cho khách, tính theo ngày hoàn tiền.
 * - Giá vốn = giá vốn lúc bán × số lượng của đơn COMPLETED (đơn RETURNED đã nhập lại kho nên không tính giá vốn).
 */

type Db = PrismaClient | Prisma.TransactionClient;
export type Bounds = { gte?: Date; lt?: Date };

const VN_OFFSET_MS = 7 * 3600_000;
const SALE_STATUSES = ["COMPLETED", "RETURNED"] as const;

function vnParts(date: Date) {
  const local = new Date(date.getTime() + VN_OFFSET_MS);
  return { day: local.toISOString().slice(0, 10), month: local.toISOString().slice(0, 7), hour: local.getUTCHours(), weekday: local.getUTCDay() };
}

async function saleOrders(db: Db, bounds: Bounds, branchId: string | null) {
  return db.order.findMany({
    where: { orderStatus: { in: [...SALE_STATUSES] }, createdAt: bounds, ...(branchId ? { branchId } : {}) },
    select: {
      id: true,
      channel: true,
      orderStatus: true,
      subtotal: true,
      discount: true,
      shippingFee: true,
      otherFees: true,
      createdAt: true,
      items: { select: { id: true, productId: true, productName: true, sku: true, quantity: true, costPrice: true, total: true } },
      // Trả hàng tại quầy từng phần: hóa đơn vẫn hoàn thành, trừ giá vốn và số lượng của phần đã trả.
      returns: { where: { kind: "COUNTER", status: "REFUNDED" }, select: { items: { select: { orderItemId: true, quantity: true, costPrice: true, total: true } } } },
    },
  });
}

type CounterReturns = Array<{ items: Array<{ orderItemId: string; quantity: number; costPrice: unknown; total: unknown }> }>;

function returnedByItem(returns: CounterReturns | undefined) {
  const map = new Map<string, { quantity: number; total: number; cost: number }>();
  for (const row of returns || []) {
    for (const item of row.items) {
      const current = map.get(item.orderItemId) || { quantity: 0, total: 0, cost: 0 };
      current.quantity += item.quantity;
      current.total += Number(item.total);
      current.cost += Number(item.costPrice) * item.quantity;
      map.set(item.orderItemId, current);
    }
  }
  return map;
}

async function refunds(db: Db, bounds: Bounds, branchId: string | null) {
  return db.refundTransaction.findMany({
    where: { createdAt: bounds, ...(branchId ? { order: { branchId } } : {}) },
    select: { amount: true, createdAt: true, order: { select: { channel: true } } },
  });
}

function orderCost(order: { orderStatus: string; items: Array<{ quantity: number; costPrice: unknown }>; returns?: CounterReturns }) {
  if (order.orderStatus !== "COMPLETED") return 0;
  const returned = [...returnedByItem(order.returns).values()].reduce((sum, row) => sum + row.cost, 0);
  return order.items.reduce((sum, item) => sum + Number(item.costPrice) * item.quantity, 0) - returned;
}

function orderRevenue(order: { subtotal: unknown; discount: unknown }) {
  return Math.max(0, Number(order.subtotal) - Number(order.discount));
}

// ---------------------------------------------------------------- Bán hàng

export type SalesGroup = "day" | "hour" | "weekday";
export type SalesRow = { key: string; label: string; orders: number; revenue: number; returns: number; netRevenue: number; cost: number; profit: number };

const WEEKDAYS = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

function groupKey(date: Date, group: SalesGroup) {
  const parts = vnParts(date);
  if (group === "hour") return { key: String(parts.hour).padStart(2, "0"), label: `${String(parts.hour).padStart(2, "0")}:00 – ${String(parts.hour).padStart(2, "0")}:59` };
  if (group === "weekday") return { key: String((parts.weekday + 6) % 7), label: WEEKDAYS[parts.weekday] };
  return { key: parts.day, label: parts.day.split("-").reverse().join("/") };
}

export async function salesReport(db: Db, bounds: Bounds, branchId: string | null, group: SalesGroup) {
  const [orders, refundRows] = await Promise.all([saleOrders(db, bounds, branchId), refunds(db, bounds, branchId)]);
  const rows = new Map<string, SalesRow>();
  const row = (date: Date) => {
    const { key, label } = groupKey(date, group);
    const current = rows.get(key) || { key, label, orders: 0, revenue: 0, returns: 0, netRevenue: 0, cost: 0, profit: 0 };
    rows.set(key, current);
    return current;
  };
  for (const order of orders) {
    const target = row(order.createdAt);
    target.orders += 1;
    target.revenue += orderRevenue(order);
    target.cost += orderCost(order);
  }
  for (const refund of refundRows) row(refund.createdAt).returns += Number(refund.amount);
  const list = [...rows.values()].map((item) => ({ ...item, netRevenue: item.revenue - item.returns, profit: item.revenue - item.returns - item.cost }));
  list.sort((left, right) => (group === "day" ? right.key.localeCompare(left.key) : left.key.localeCompare(right.key)));
  return { rows: list, totals: sumRows(list) };
}

function sumRows(rows: SalesRow[]) {
  return rows.reduce(
    (sum, row) => ({ orders: sum.orders + row.orders, revenue: sum.revenue + row.revenue, returns: sum.returns + row.returns, netRevenue: sum.netRevenue + row.netRevenue, cost: sum.cost + row.cost, profit: sum.profit + row.profit }),
    { orders: 0, revenue: 0, returns: 0, netRevenue: 0, cost: 0, profit: 0 },
  );
}

// ---------------------------------------------------------------- Kênh bán

export const CHANNEL_NAMES: Record<string, string> = { POS: "Bán tại quầy", WEB: "Website", ADMIN: "Đơn tạo ở trang quản trị", QR: "Gọi món QR", SHOPEE: "Shopee", TIKTOK_SHOP: "TikTok Shop", LAZADA: "Lazada", FACEBOOK: "Facebook" };

export async function channelReport(db: Db, bounds: Bounds, branchId: string | null) {
  const [orders, refundRows] = await Promise.all([saleOrders(db, bounds, branchId), refunds(db, bounds, branchId)]);
  const rows = new Map<string, SalesRow>();
  const row = (channel: string) => {
    const current = rows.get(channel) || { key: channel, label: CHANNEL_NAMES[channel] || channel, orders: 0, revenue: 0, returns: 0, netRevenue: 0, cost: 0, profit: 0 };
    rows.set(channel, current);
    return current;
  };
  for (const order of orders) {
    const target = row(order.channel);
    target.orders += 1;
    target.revenue += orderRevenue(order);
    target.cost += orderCost(order);
  }
  for (const refund of refundRows) row(refund.order.channel).returns += Number(refund.amount);
  const list = [...rows.values()].map((item) => ({ ...item, netRevenue: item.revenue - item.returns, profit: item.revenue - item.returns - item.cost })).sort((left, right) => right.netRevenue - left.netRevenue);
  return { rows: list, totals: sumRows(list) };
}

// ---------------------------------------------------------------- Hàng hóa

export type ProductSalesRow = { productId: string; name: string; sku: string; quantity: number; returnedQuantity: number; revenue: number; cost: number; profit: number };

export async function productSalesReport(db: Db, bounds: Bounds, branchId: string | null) {
  const orders = await saleOrders(db, bounds, branchId);
  const rows = new Map<string, ProductSalesRow>();
  for (const order of orders) {
    const ratio = Number(order.subtotal) > 0 ? orderRevenue(order) / Number(order.subtotal) : 1;
    const returned = returnedByItem(order.returns);
    for (const item of order.items) {
      const key = item.productId || item.productName;
      const row = rows.get(key) || { productId: item.productId || "", name: item.productName, sku: item.sku || "", quantity: 0, returnedQuantity: 0, revenue: 0, cost: 0, profit: 0 };
      row.quantity += item.quantity;
      // Đơn trả hàng: hàng đã về kho, không tính doanh thu và giá vốn của dòng này.
      if (order.orderStatus === "RETURNED") row.returnedQuantity += item.quantity;
      else {
        const back = returned.get(item.id);
        row.returnedQuantity += back?.quantity || 0;
        row.revenue += Number(item.total) * ratio - (back?.total || 0);
        row.cost += Number(item.costPrice) * (item.quantity - (back?.quantity || 0));
      }
      rows.set(key, row);
    }
  }
  const list = [...rows.values()].map((row) => ({ ...row, revenue: Math.round(row.revenue), profit: Math.round(row.revenue - row.cost) })).sort((left, right) => right.revenue - left.revenue);
  return list;
}

export type StockMovementRow = { productId: string; name: string; sku: string; opening: number; inQuantity: number; outQuantity: number; closing: number; costPrice: number; openingValue: number; closingValue: number };

/** Signed change of one transaction for the branch it touched (or the shop when branchId is null). */
function signedDelta(row: { type: string; quantity: number; beforeQuantity: number; afterQuantity: number }) {
  if (row.type === "ADJUST" || row.type === "PRODUCTION") return row.afterQuantity - row.beforeQuantity;
  if (row.type === "EXPORT" || row.type === "TRANSFER_OUT") return -row.quantity;
  return row.quantity;
}

/** Xuất nhập tồn: tồn đầu kỳ, nhập, xuất, tồn cuối kỳ theo giao dịch kho (của một chi nhánh hoặc cả cửa hàng). */
export async function stockMovementReport(db: Db, bounds: Bounds, branchId: string | null) {
  const transfers = branchId ? {} : { type: { notIn: ["TRANSFER_IN", "TRANSFER_OUT"] as Array<"TRANSFER_IN" | "TRANSFER_OUT"> } };
  const after = bounds.lt ? { createdAt: { gte: bounds.lt } } : null;
  const [products, inRange, afterRange, defaultId] = await Promise.all([
    db.product.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, costPrice: true, inventory: { select: { quantity: true } }, branchStocks: { select: { branchId: true, quantity: true } } },
    }),
    db.inventoryTransaction.findMany({ where: { createdAt: bounds, ...(branchId ? { branchId } : {}), ...transfers }, select: { productId: true, type: true, quantity: true, beforeQuantity: true, afterQuantity: true } }),
    after ? db.inventoryTransaction.findMany({ where: { ...after, ...(branchId ? { branchId } : {}), ...transfers }, select: { productId: true, type: true, quantity: true, beforeQuantity: true, afterQuantity: true } }) : Promise.resolve([]),
    defaultBranchId(db as Prisma.TransactionClient),
  ]);
  const moves = new Map<string, { in: number; out: number }>();
  for (const row of inRange) {
    const delta = signedDelta(row);
    const current = moves.get(row.productId) || { in: 0, out: 0 };
    if (delta >= 0) current.in += delta;
    else current.out -= delta;
    moves.set(row.productId, current);
  }
  const later = new Map<string, number>();
  for (const row of afterRange) later.set(row.productId, (later.get(row.productId) || 0) + signedDelta(row));

  const rows: StockMovementRow[] = [];
  for (const product of products) {
    const total = product.inventory?.quantity || 0;
    const now = branchId ? branchQuantityOf(product.branchStocks, branchId, defaultId, total) : total;
    const move = moves.get(product.id) || { in: 0, out: 0 };
    const closing = now - (later.get(product.id) || 0);
    const opening = closing - move.in + move.out;
    if (!opening && !closing && !move.in && !move.out) continue;
    const costPrice = Number(product.costPrice);
    rows.push({ productId: product.id, name: product.name, sku: product.sku, opening, inQuantity: move.in, outQuantity: move.out, closing, costPrice, openingValue: opening * costPrice, closingValue: closing * costPrice });
  }
  return rows;
}

// ---------------------------------------------------------------- Tài chính

export type FinanceLine = { key: string; label: string; values: number[]; total: number; level: 0 | 1; strong?: boolean };

// Tiền cọc đặt bàn, đặt hàng, đặt phòng: thu/hoàn cọc không phải thu nhập/chi phí; cọc khách bỏ (mất cọc) là thu nhập khác.
const CAPITAL_OR_SUPPLIER = new Set(["Trả nợ nhà cung cấp", "Trả tiền nhập hàng", "Rút vốn", "Hoàn cọc đặt bàn", "Hoàn cọc đặt hàng", "Hoàn cọc đặt phòng"]);
const NOT_INCOME = new Set(["Khách trả nợ", "Góp vốn", "Số dư đầu kỳ", "Thu tiền cọc đặt bàn", "Thu tiền cọc đặt hàng", "Thu tiền cọc đặt phòng"]);

/** Báo cáo kết quả hoạt động kinh doanh theo tháng (giờ Việt Nam). Hàng xuất hủy, xuất dùng nội bộ và kiểm kho thiếu tính vào chi phí theo giá vốn. */
export async function financeReport(db: Db, bounds: Bounds, branchId: string | null) {
  const [orders, refundRows, expenses, docs, vouchers, forfeited, forfeitedOrders, forfeitedRooms] = await Promise.all([
    saleOrders(db, bounds, branchId),
    refunds(db, bounds, branchId),
    branchId ? Promise.resolve([]) : db.expense.findMany({ where: { status: "ACTIVE", createdAt: bounds }, select: { amount: true, createdAt: true } }),
    db.stockDocument.findMany({ where: { status: "COMPLETED", type: { in: ["WRITE_OFF", "INTERNAL_USE", "STOCKTAKE"] }, completedAt: bounds, ...(branchId ? { branchId } : {}) }, select: { type: true, totalValue: true, completedAt: true } }),
    db.cashVoucher.findMany({ where: { cancelledAt: null, debtId: null, purchaseOrderId: null, occurredAt: bounds, ...(branchId ? { branchId } : {}) }, select: { type: true, category: true, amount: true, occurredAt: true } }),
    db.reservation.findMany({ where: { depositStatus: "FORFEITED", depositSettledAt: bounds, ...(branchId ? { branchId } : {}) }, select: { depositAmount: true, depositSettledAt: true } }),
    db.customerOrder.findMany({ where: { depositStatus: "FORFEITED", depositSettledAt: bounds, ...(branchId ? { branchId } : {}) }, select: { depositAmount: true, depositSettledAt: true } }),
    db.roomBooking.findMany({ where: { depositStatus: "FORFEITED", depositSettledAt: bounds, ...(branchId ? { branchId } : {}) }, select: { depositAmount: true, depositSettledAt: true } }),
  ]);

  const months = new Set<string>();
  const bucket = new Map<string, Map<string, number>>();
  const add = (key: string, date: Date | null, amount: number) => {
    if (!date || !amount) return;
    const month = vnParts(date).month;
    months.add(month);
    const row = bucket.get(key) || new Map<string, number>();
    row.set(month, (row.get(month) || 0) + amount);
    bucket.set(key, row);
  };
  for (const order of orders) {
    add("gross", order.createdAt, Number(order.subtotal));
    add("discount", order.createdAt, Number(order.discount));
    add("cost", order.createdAt, orderCost(order));
    add("shipping", order.createdAt, Number(order.shippingFee));
    add("otherFees", order.createdAt, Number(order.otherFees));
  }
  for (const refund of refundRows) add("returns", refund.createdAt, Number(refund.amount));
  for (const expense of expenses) add("expenses", expense.createdAt, Number(expense.amount));
  for (const doc of docs) {
    const value = Number(doc.totalValue);
    if (doc.type === "WRITE_OFF") add("writeOff", doc.completedAt, value);
    else if (doc.type === "INTERNAL_USE") add("internalUse", doc.completedAt, value);
    else if (value < 0) add("stocktakeLoss", doc.completedAt, -value);
    else add("stocktakeGain", doc.completedAt, value);
  }
  for (const row of [...forfeited, ...forfeitedOrders, ...forfeitedRooms]) add("otherIncome", row.depositSettledAt, Number(row.depositAmount));
  for (const voucher of vouchers) {
    if (voucher.type === "RECEIPT" && !NOT_INCOME.has(voucher.category)) add("otherIncome", voucher.occurredAt, Number(voucher.amount));
    if (voucher.type === "PAYMENT" && !CAPITAL_OR_SUPPLIER.has(voucher.category)) add("otherExpense", voucher.occurredAt, Number(voucher.amount));
  }

  const columns = [...months].sort();
  const values = (key: string) => columns.map((month) => bucket.get(key)?.get(month) || 0);
  const combine = (parts: Array<[string, 1 | -1]>) => columns.map((_, index) => parts.reduce((sum, [key, sign]) => sum + sign * values(key)[index], 0));
  const line = (key: string, label: string, data: number[], level: 0 | 1 = 1, strong = false): FinanceLine => ({ key, label, values: data, total: data.reduce((sum, value) => sum + value, 0), level, strong });

  const netRevenue = combine([["gross", 1], ["discount", -1], ["returns", -1]]);
  const grossProfit = combine([["gross", 1], ["discount", -1], ["returns", -1], ["cost", -1]]);
  const costs = combine([["expenses", 1], ["writeOff", 1], ["internalUse", 1], ["stocktakeLoss", 1], ["otherExpense", 1]]);
  const income = combine([["shipping", 1], ["otherFees", 1], ["stocktakeGain", 1], ["otherIncome", 1]]);
  const netProfit = columns.map((_, index) => grossProfit[index] - costs[index] + income[index]);

  const lines: FinanceLine[] = [
    line("gross", "Doanh thu bán hàng (1)", values("gross"), 0, true),
    line("deductions", "Giảm trừ doanh thu (2)", combine([["discount", 1], ["returns", 1]]), 0),
    line("discount", "Giảm giá hóa đơn", values("discount")),
    line("returns", "Giá trị hàng bị trả lại", values("returns")),
    line("netRevenue", "Doanh thu thuần (3) = (1) − (2)", netRevenue, 0, true),
    line("cost", "Giá vốn hàng bán (4)", values("cost"), 0),
    line("grossProfit", "Lợi nhuận gộp về bán hàng (5) = (3) − (4)", grossProfit, 0, true),
    line("costs", "Chi phí (6)", costs, 0),
    line("expenses", "Chi phí ghi nhận ở mục Chi phí", values("expenses")),
    line("otherExpense", "Phiếu chi khác (lương, vận hành...)", values("otherExpense")),
    line("writeOff", "Xuất hủy hàng hóa", values("writeOff")),
    line("internalUse", "Xuất dùng nội bộ", values("internalUse")),
    line("stocktakeLoss", "Kiểm kho thiếu", values("stocktakeLoss")),
    line("income", "Thu nhập khác (7)", income, 0),
    line("shipping", "Phí giao hàng thu của khách", values("shipping")),
    line("otherFees", "Thu khác trên hóa đơn (phí dịch vụ, phụ thu)", values("otherFees")),
    line("otherIncome", "Phiếu thu khác, tiền khách mất cọc", values("otherIncome")),
    line("stocktakeGain", "Kiểm kho thừa", values("stocktakeGain")),
    line("netProfit", "Lợi nhuận thuần (8) = (5) − (6) + (7)", netProfit, 0, true),
  ];
  return { columns, lines, branchFiltered: Boolean(branchId) };
}
