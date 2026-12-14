import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { earnOrderPoints, reverseOrderPoints } from "@/server/services/loyalty-service";
import { AdminFormError } from "@/lib/admin-form";
import { exportReservedStock, importStock, releaseReservedStock } from "@/server/services/inventory-service";
import { orderItemStockRows, reserveForOrderLine } from "@/server/services/recipe-service";

export type CreateOrderInput = {
  productId: string;
  quantity: number;
  customerId: string | null;
  shippingFee: number;
  discount: number;
  note: string | null;
};

export function orderCode() {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SO${now.toISOString().slice(0, 10).replaceAll("-", "")}${rand}`;
}

async function lockOrderForUpdate(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
}

async function releaseOrderReservedStock(tx: Prisma.TransactionClient, order: { items: Array<{ productId: string | null; quantity: number; stockComponents?: unknown }> }) {
  for (const item of order.items) {
    for (const row of orderItemStockRows(item)) await releaseReservedStock(tx, row.productId, row.quantity);
  }
}

export async function createAdminOrder(tx: Prisma.TransactionClient, input: CreateOrderInput, userId: string, branchId: string | null = null) {
  const product = await tx.product.findUnique({ where: { id: input.productId }, include: { inventory: true } });
  if (!product || product.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Sản phẩm không hợp lệ.");

  const reserved = await reserveForOrderLine(tx, input.productId, input.quantity);

  const salePrice = Number(product.salePrice);
  const costPrice = reserved.unitCost;
  const subtotal = salePrice * input.quantity;
  const total = Math.max(0, subtotal + input.shippingFee - input.discount);
  const order = await tx.order.create({
    data: {
      orderCode: orderCode(),
      sellerId: userId,
      branchId,
      customerId: input.customerId,
      subtotal,
      shippingFee: input.shippingFee,
      discount: input.discount,
      total,
      paymentStatus: total > 0 ? "UNPAID" : "PAID",
      orderStatus: "NEW",
      note: input.note,
      items: { create: [{ productId: input.productId, productName: product.name, sku: product.sku, quantity: input.quantity, costPrice, salePrice, total: subtotal, stockComponents: reserved.components ?? undefined }] },
    },
  });

  await tx.activityLog.create({ data: { userId, action: "CREATE_ORDER", entityType: "Order", entityId: order.id, description: `Tạo đơn hàng ${order.orderCode}` } });
  if (input.customerId) {
    await tx.customerTimeline.create({ data: { customerId: input.customerId, type: "ORDER", title: `Tạo đơn hàng ${order.orderCode}`, note: input.note || `Giá trị đơn ${total}`, createdById: userId } });
  }
  return order;
}

export async function transitionOrderStatus(tx: Prisma.TransactionClient, id: string, nextStatus: OrderStatus, userId: string) {
  await lockOrderForUpdate(tx, id);
  const order = await tx.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  if (order.orderStatus === nextStatus) return order;
  if (["CANCELLED", "RETURNED"].includes(order.orderStatus)) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn hàng đã kết thúc, không thể đổi trạng thái.");
  }
  if (order.orderStatus === "COMPLETED" && nextStatus !== "RETURNED") {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn hàng đã hoàn tất, chỉ có thể xử lý trả hàng.");
  }

  if (nextStatus === "CANCELLED") {
    await releaseOrderReservedStock(tx, order);
  }

  if (nextStatus === "COMPLETED") {
    for (const item of order.items) {
      for (const row of orderItemStockRows(item)) await exportReservedStock(tx, { productId: row.productId, quantity: row.quantity, type: "EXPORT", note: `Xuất kho đơn ${order.orderCode}`, branchId: order.branchId });
    }
    if (order.customerId) {
      await tx.customer.update({ where: { id: order.customerId }, data: { totalOrders: { increment: 1 }, totalSpent: { increment: order.total } } });
      await earnOrderPoints(tx, order, userId);
    }
  }

  // RETURNED path chỉ dùng khi không có return request, stock restore do return-service xử lý.
  if (nextStatus === "RETURNED") {
    if (order.orderStatus === "COMPLETED") {
      const hasReturnRequest = await tx.returnRequest.findFirst({ where: { orderId: id, status: { in: ["APPROVED", "RECEIVED", "REFUNDED"] } } });
      if (!hasReturnRequest) {
        for (const item of order.items) {
          for (const row of orderItemStockRows(item)) await importStock(tx, { productId: row.productId, quantity: row.quantity, type: "RETURN", note: `Hoàn kho đơn ${order.orderCode}`, branchId: order.branchId });
        }
      }
      if (order.customerId) {
        await tx.customer.update({ where: { id: order.customerId }, data: { totalOrders: { decrement: 1 }, totalSpent: { decrement: order.total } } });
        await reverseOrderPoints(tx, order, userId);
      }
    } else {
      await releaseOrderReservedStock(tx, order);
    }
  }

  const updated = await tx.order.update({ where: { id }, data: { orderStatus: nextStatus } });
  const channelStatus = nextStatus === "PACKING" ? "CONFIRMED" : nextStatus;
  const channelOrders = await tx.channelOrder.findMany({ where: { orderId: id }, select: { id: true } });
  for (const channelOrder of channelOrders) {
    await tx.channelOrder.update({ where: { id: channelOrder.id }, data: { status: channelStatus } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "ChannelOrder", entityId: channelOrder.id, description: `Đồng bộ trạng thái đơn sàn: ${channelStatus}` } });
  }
  await tx.activityLog.create({ data: { userId, action: "UPDATE_ORDER_STATUS", entityType: "Order", entityId: order.id, description: `Đổi trạng thái ${order.orderCode} sang ${nextStatus}` } });
  return updated;
}
