import type { Prisma, ReturnStatus } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { importStock, releaseReservedStock } from "@/server/services/inventory-service";
import { orderItemStockRows } from "@/server/services/recipe-service";
import { reverseOrderPoints, takeBackReturnPoints } from "@/server/services/loyalty-service";

export type CreateReturnInput = {
  orderId: string;
  refundAmount: number;
  reason: string;
  note: string | null;
};

export function returnCode() {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RT${now.toISOString().slice(0, 10).replaceAll("-", "")}${rand}`;
}

async function lockOrderForUpdate(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
}

async function lockReturnForUpdate(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "ReturnRequest" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy yêu cầu trả hàng.");
}

async function releaseOrderReservedStock(tx: Prisma.TransactionClient, items: Array<{ productId: string | null; quantity: number; stockComponents?: unknown }>) {
  for (const item of items) {
    for (const row of orderItemStockRows(item)) await releaseReservedStock(tx, row.productId, row.quantity);
  }
}

export async function createReturnRequest(tx: Prisma.TransactionClient, input: CreateReturnInput, userId: string) {
  await lockOrderForUpdate(tx, input.orderId);
  const order = await tx.order.findUnique({ where: { id: input.orderId }, include: { payments: true } });
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  if (!["COMPLETED", "SHIPPING"].includes(order.orderStatus)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ tạo trả hàng cho đơn đã giao hoặc đang giao.");
  if (await tx.returnRequest.count({ where: { orderId: order.id, status: { not: "REJECTED" } } })) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn đã có phiếu trả hàng. Trả tiếp phần còn lại bằng Trả hàng tại quầy.");

  const paid = order.payments.reduce((sum, item) => sum + Number(item.amount), 0);
  const refundAmount = Math.min(input.refundAmount, paid || Number(order.total));
  const request = await tx.returnRequest.create({
    data: {
      code: returnCode(),
      orderId: input.orderId,
      reason: input.reason || "Khác",
      refundAmount,
      note: input.note,
      createdById: userId,
    },
  });
  await tx.activityLog.create({ data: { userId, action: "CREATE_RETURN_REQUEST", entityType: "ReturnRequest", entityId: request.id, description: `Tạo yêu cầu trả hàng ${request.code}` } });
  await tx.notification.create({ data: { userId, level: "WARNING", title: `Yêu cầu trả hàng ${request.code}`, message: `Đơn ${order.orderCode} cần xử lý trả hàng.`, entityType: "ReturnRequest", entityId: request.id } });
  return request;
}

export async function transitionReturnStatus(tx: Prisma.TransactionClient, id: string, status: ReturnStatus, userId: string) {
  await lockReturnForUpdate(tx, id);
  const row = await tx.returnRequest.findUnique({ where: { id }, include: { order: { include: { items: true } }, refunds: true } });
  if (!row) throw new AdminFormError("NOT_FOUND", "Không tìm thấy yêu cầu trả hàng.");
  await lockOrderForUpdate(tx, row.orderId);
  if (["REFUNDED", "REJECTED"].includes(row.status)) return row;
  if (status === "APPROVED" && row.status !== "REQUESTED") return row;
  if (status === "RECEIVED" && row.status !== "APPROVED") return row;
  if (status === "REFUNDED" && row.status !== "RECEIVED") return row;

  if (status === "RECEIVED" && row.order.orderStatus === "COMPLETED") {
    for (const item of row.order.items) {
      for (const stock of orderItemStockRows(item)) await importStock(tx, { productId: stock.productId, quantity: stock.quantity, type: "RETURN", note: `Hoàn kho ${row.code}`, branchId: row.order.branchId });
    }
  } else if (status === "RECEIVED") {
    await releaseOrderReservedStock(tx, row.order.items);
  }

  if (status === "REFUNDED") {
    const alreadyRefunded = row.refunds.reduce((sum, item) => sum + Number(item.amount), 0);
    const amount = Math.max(0, Number(row.refundAmount) - alreadyRefunded);
    if (amount > 0) await tx.refundTransaction.create({ data: { returnRequestId: row.id, orderId: row.orderId, amount, method: "BANK_TRANSFER", note: `Hoàn tiền ${row.code}`, refundedById: userId } });
    await tx.order.update({ where: { id: row.orderId }, data: { orderStatus: "RETURNED", paymentStatus: "REFUNDED" } });
    if (row.order.orderStatus === "COMPLETED" && row.order.customerId) {
      await tx.customer.update({ where: { id: row.order.customerId }, data: { totalOrders: { decrement: 1 }, totalSpent: { decrement: row.order.total } } });
      await reverseOrderPoints(tx, row.order, userId);
    }
    if (row.order.customerId) {
      await tx.customerTimeline.create({ data: { customerId: row.order.customerId, type: "SUPPORT", title: `Hoàn tiền ${row.code}`, note: `Đã hoàn ${amount}`, createdById: userId } });
    }
  }

  await tx.returnRequest.update({ where: { id }, data: { status, receivedAt: status === "RECEIVED" ? new Date() : row.receivedAt, refundedAt: status === "REFUNDED" ? new Date() : row.refundedAt } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE_RETURN_STATUS", entityType: "ReturnRequest", entityId: id, description: `Đổi trạng thái ${row.code} sang ${status}` } });
  return row;
}

// ------------------------------------------------------------------ Trả / đổi hàng tại quầy

/** Phương thức nội bộ: tiền hàng trả được trừ thẳng vào hóa đơn đổi hàng (không đi qua quỹ). */
export const EXCHANGE_METHOD = "EXCHANGE";
export const COUNTER_REFUND_METHODS = ["CASH", "TRANSFER", "CARD"] as const;
export type CounterRefundMethod = (typeof COUNTER_REFUND_METHODS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReturnableLine = {
  orderItemId: string;
  productId: string | null;
  productName: string;
  sku: string | null;
  unitName: string;
  unitConversion: number;
  /** Số lượng theo đơn vị cơ bản. */
  sold: number;
  returned: number;
  remaining: number;
  /** Giá hoàn cho 1 đơn vị cơ bản, đã phân bổ giảm giá hóa đơn. */
  unitRefund: number;
};

export type ReturnableOrder = {
  id: string;
  orderCode: string;
  createdAt: string;
  customerId: string | null;
  customerName: string | null;
  total: number;
  /** Ngày còn lại trong thời hạn đổi trả (null = không giới hạn; âm = quá hạn). */
  daysLeft: number | null;
  returnDays: number | null;
  lines: ReturnableLine[];
};

/** Hóa đơn và các dòng còn trả được (đã trừ số đã trả trước đó). */
export async function returnableOrder(tx: Prisma.TransactionClient, orderId: string, now = new Date()): Promise<ReturnableOrder> {
  const [order, setting] = await Promise.all([
    tx.order.findUnique({ where: { id: orderId }, include: { items: true, customer: { select: { name: true } }, returns: { where: { status: { not: "REJECTED" } }, select: { kind: true, items: { select: { orderItemId: true, quantity: true } } } } } }),
    tx.storeSetting.findUnique({ where: { id: "default" }, select: { returnDays: true } }),
  ]);
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy hóa đơn.");
  if (order.orderStatus !== "COMPLETED") throw new AdminFormError("BUSINESS_RULE_ERROR", order.orderStatus === "RETURNED" ? "Hóa đơn đã trả hết hàng." : "Chỉ trả hàng cho hóa đơn đã hoàn thành.");
  if (order.returns.some((row) => row.kind !== "COUNTER")) throw new AdminFormError("BUSINESS_RULE_ERROR", "Hóa đơn đang có yêu cầu trả cả đơn. Xử lý ở màn Trả hàng.");
  const returnedBy = new Map<string, number>();
  for (const row of order.returns) for (const item of row.items) returnedBy.set(item.orderItemId, (returnedBy.get(item.orderItemId) || 0) + item.quantity);
  const subtotal = Number(order.subtotal);
  const factor = subtotal > 0 ? Math.max(0, subtotal - Number(order.discount)) / subtotal : 1;
  const returnDays = setting?.returnDays ?? null;
  const daysLeft = returnDays === null ? null : returnDays - Math.floor((now.getTime() - order.createdAt.getTime()) / DAY_MS);
  return {
    id: order.id,
    orderCode: order.orderCode,
    createdAt: order.createdAt.toISOString(),
    customerId: order.customerId,
    customerName: order.customer?.name ?? null,
    total: Number(order.total),
    daysLeft,
    returnDays,
    lines: order.items.map((item) => {
      const returned = returnedBy.get(item.id) || 0;
      return {
        orderItemId: item.id,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unitName: item.unitConversion > 1 ? `${item.unitName || ""} (${item.unitConversion})`.trim() : item.unitName || "",
        unitConversion: item.unitConversion,
        sold: item.quantity,
        returned,
        remaining: Math.max(0, item.quantity - returned),
        unitRefund: item.quantity > 0 ? (Number(item.total) / item.quantity) * factor : 0,
      };
    }),
  };
}

export type CounterReturnInput = {
  orderId: string;
  /** quantity theo đơn vị cơ bản. */
  items: Array<{ orderItemId: string; quantity: number }>;
  reason: string;
  /** Phí trả hàng giữ lại. */
  fee: number;
  refundMethod: CounterRefundMethod;
  /** Quản lý cho trả quá thời hạn đổi trả. */
  allowExpired: boolean;
  note?: string | null;
  branchId?: string | null;
};

export type CounterReturnQuote = {
  order: ReturnableOrder;
  lines: Array<ReturnableLine & { quantity: number; total: number }>;
  goodsValue: number;
  fee: number;
  /** Tiền trả khách (hoặc trừ vào hóa đơn đổi) = tiền hàng − phí. */
  refund: number;
};

export async function quoteCounterReturn(tx: Prisma.TransactionClient, input: CounterReturnInput, canOverride: boolean): Promise<CounterReturnQuote> {
  await lockOrderForUpdate(tx, input.orderId);
  const order = await returnableOrder(tx, input.orderId);
  if (order.daysLeft !== null && order.daysLeft < 0) {
    if (!input.allowExpired) throw new AdminFormError("BUSINESS_RULE_ERROR", `Hóa đơn đã quá thời hạn đổi trả ${order.returnDays} ngày.`);
    if (!canOverride) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ quản lý mới cho trả hàng quá hạn.");
  }
  const byId = new Map(order.lines.map((line) => [line.orderItemId, line]));
  const seen = new Set<string>();
  const lines: CounterReturnQuote["lines"] = [];
  for (const item of input.items) {
    if (item.quantity <= 0) continue;
    const line = byId.get(item.orderItemId);
    if (!line || seen.has(item.orderItemId)) throw new AdminFormError("VALIDATION_ERROR", "Dòng hàng trả không thuộc hóa đơn.");
    seen.add(item.orderItemId);
    if (item.quantity > line.remaining) throw new AdminFormError("BUSINESS_RULE_ERROR", `${line.productName} chỉ còn trả được ${line.remaining}.`);
    lines.push({ ...line, quantity: item.quantity, total: Math.round(line.unitRefund * item.quantity) });
  }
  if (!lines.length) throw new AdminFormError("VALIDATION_ERROR", "Chọn hàng và số lượng cần trả.");
  const goodsValue = lines.reduce((sum, line) => sum + line.total, 0);
  const fee = Math.round(Math.max(0, input.fee || 0));
  if (fee > goodsValue) throw new AdminFormError("VALIDATION_ERROR", "Phí trả hàng không được lớn hơn tiền hàng trả.");
  return { order, lines, goodsValue, fee, refund: goodsValue - fee };
}

/**
 * Ghi nhận trả hàng tại quầy: nhập lại kho, tạo phiếu trả, thu lại điểm, cập nhật hóa đơn.
 * Tiền trả khách ghi sau bằng settleCounterRefund (khi đổi hàng: sau khi đã tạo hóa đơn mới).
 */
export async function recordCounterReturn(tx: Prisma.TransactionClient, quote: CounterReturnQuote, input: CounterReturnInput, userId: string, exchanging = false) {
  const order = await tx.order.findUnique({ where: { id: quote.order.id }, include: { items: true } });
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy hóa đơn.");
  const code = returnCode();
  const itemById = new Map(order.items.map((item) => [item.id, item]));
  for (const line of quote.lines) {
    const item = itemById.get(line.orderItemId)!;
    for (const row of orderItemStockRows({ productId: item.productId, quantity: line.quantity, stockComponents: item.stockComponents })) {
      await importStock(tx, { productId: row.productId, quantity: row.quantity, type: "RETURN", note: `Trả hàng ${code} (HĐ ${order.orderCode})`, branchId: input.branchId ?? order.branchId });
    }
  }
  const request = await tx.returnRequest.create({
    data: {
      code,
      orderId: order.id,
      kind: "COUNTER",
      status: "REFUNDED",
      reason: input.reason || "Khách đổi ý",
      refundAmount: quote.refund,
      fee: quote.fee,
      note: input.note ?? null,
      branchId: input.branchId ?? order.branchId,
      receivedAt: new Date(),
      refundedAt: new Date(),
      createdById: userId,
      items: {
        create: quote.lines.map((line) => {
          const item = itemById.get(line.orderItemId)!;
          return { orderItemId: line.orderItemId, productId: line.productId, productName: line.productName, sku: line.sku, quantity: line.quantity, price: line.unitRefund, costPrice: item.costPrice, total: line.total };
        }),
      },
    },
  });

  const fullyReturned = quote.order.lines.every((line) => line.remaining - (quote.lines.find((row) => row.orderItemId === line.orderItemId)?.quantity || 0) <= 0);
  let pointsTaken = 0;
  if (fullyReturned) {
    await tx.order.update({ where: { id: order.id }, data: { orderStatus: "RETURNED", paymentStatus: "REFUNDED" } });
    await reverseOrderPoints(tx, order, userId);
  } else {
    pointsTaken = await takeBackReturnPoints(tx, order, quote.goodsValue, userId);
  }
  if (order.customerId) {
    await tx.customer.update({ where: { id: order.customerId }, data: { totalSpent: { decrement: quote.refund }, ...(fullyReturned ? { totalOrders: { decrement: 1 } } : {}) } });
    await tx.customerTimeline.create({ data: { customerId: order.customerId, type: "SUPPORT", title: `${exchanging ? "Đổi" : "Trả"} hàng ${code}`, note: `HĐ ${order.orderCode}: hoàn ${quote.refund}${quote.fee ? `, phí ${quote.fee}` : ""}`, createdById: userId } });
  }
  await tx.activityLog.create({ data: { userId, action: "CREATE_RETURN_REQUEST", entityType: "ReturnRequest", entityId: request.id, description: `${exchanging ? "Đổi" : "Trả"} hàng tại quầy ${code} (HĐ ${order.orderCode}): ${quote.lines.reduce((sum, line) => sum + line.quantity, 0)} sản phẩm, hoàn ${quote.refund}` } });
  return { returnId: request.id, code, orderId: order.id, orderCode: order.orderCode, refund: quote.refund, fee: quote.fee, goodsValue: quote.goodsValue, fullyReturned, pointsTaken };
}

/**
 * Tiền trả khách: phần `credit` đã trừ vào hóa đơn đổi (phương thức EXCHANGE, không qua quỹ), phần còn lại trả theo refundMethod.
 */
export async function settleCounterRefund(tx: Prisma.TransactionClient, ret: { returnId: string; code: string; orderId: string; refund: number }, refundMethod: CounterRefundMethod, userId: string, exchange?: { orderId: string; orderCode: string; credit: number }) {
  const credit = Math.min(Math.max(0, exchange?.credit ?? 0), ret.refund);
  const cashOut = ret.refund - credit;
  if (credit > 0) await tx.refundTransaction.create({ data: { returnRequestId: ret.returnId, orderId: ret.orderId, amount: credit, method: EXCHANGE_METHOD, note: `Trừ vào hóa đơn đổi ${exchange!.orderCode}`, refundedById: userId } });
  if (cashOut > 0) await tx.refundTransaction.create({ data: { returnRequestId: ret.returnId, orderId: ret.orderId, amount: cashOut, method: refundMethod, note: `Trả tiền khách ${ret.code}`, refundedById: userId } });
  if (exchange) await tx.returnRequest.update({ where: { id: ret.returnId }, data: { exchangeOrderId: exchange.orderId } });
  return { credit, cashOut };
}
