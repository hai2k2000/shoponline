import type { Prisma, ShipmentStatus } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

export type ShipmentInput = {
  orderId: string;
  carrier: string;
  partnerId?: string | null;
  service: string | null;
  trackingCode: string | null;
  shippingFee: number;
  codAmount?: number;
  feePayer?: "SHOP" | "CUSTOMER";
  weightGram?: number | null;
  receiverName?: string | null;
  receiverPhone?: string | null;
  receiverAddress?: string | null;
  status: ShipmentStatus;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  note: string | null;
};

async function lockOrderForUpdate(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
}

export async function createShipment(tx: Prisma.TransactionClient, input: ShipmentInput, userId: string) {
  await lockOrderForUpdate(tx, input.orderId);
  const order = await tx.order.findUnique({ where: { id: input.orderId } });
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  if (["CANCELLED", "RETURNED"].includes(order.orderStatus)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không thể tạo vận đơn cho đơn đã hủy hoặc trả hàng.");
  const paid = Number((await tx.paymentTransaction.aggregate({ where: { orderId: order.id }, _sum: { amount: true } }))._sum.amount || 0);
  const codAmount = input.codAmount ?? Math.max(0, Number(order.total) - paid);
  if (codAmount > Math.max(0, Number(order.total) - paid)) throw new AdminFormError("BUSINESS_RULE_ERROR", `COD không được vượt số còn phải thu của đơn ${order.orderCode}.`);
  const partner = input.partnerId ? await tx.deliveryPartner.findUnique({ where: { id: input.partnerId } }) : null;
  if (input.partnerId && (!partner || partner.status !== "ACTIVE")) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đối tác giao hàng không hợp lệ hoặc đã ngừng hoạt động.");
  if (!partner && !input.carrier.trim()) throw new AdminFormError("VALIDATION_ERROR", "Chọn đối tác hoặc nhập tên đơn vị giao khác.");
  input.carrier = partner?.name || input.carrier.trim();
  const shipment = await tx.shipment.create({ data: { ...input, codAmount, codStatus: input.status === "DELIVERED" && codAmount > 0 ? "PENDING" : "NONE", feePayer: input.feePayer || "SHOP", partnerId: input.partnerId || null, createdById: userId } });
  if (shipment.status === "SHIPPED" && !["COMPLETED", "CANCELLED", "RETURNED"].includes(order.orderStatus)) {
    await tx.order.update({ where: { id: input.orderId }, data: { orderStatus: "SHIPPING" } });
  }
  await tx.activityLog.create({ data: { userId, action: "CREATE_SHIPMENT", entityType: "Shipment", entityId: shipment.id, description: `Tạo vận đơn cho ${order.orderCode}` } });
  return shipment;
}

export async function updateShipmentStatus(tx: Prisma.TransactionClient, id: string, status: ShipmentStatus, userId: string) {
  await tx.$queryRaw`SELECT id FROM "Shipment" WHERE id = ${id} FOR UPDATE`;
  const shipment = await tx.shipment.findUnique({ where: { id } });
  if (!shipment) throw new AdminFormError("NOT_FOUND", "Không tìm thấy vận đơn.");
  if (shipment.reconciliationId && shipment.codStatus !== "RECONCILED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Vận đơn đang thuộc phiếu đối soát. Hủy phiếu nháp trước khi sửa.");
  await lockOrderForUpdate(tx, shipment.orderId);
  const order = await tx.order.findUnique({ where: { id: shipment.orderId } });
  if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
  if (shipment.codStatus === "RECONCILED" && (["PENDING", "PACKED", "SHIPPED", "FAILED", "RETURNED"] as string[]).includes(status)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Vận đơn đã đối soát, không thể lùi trạng thái hoặc hoàn/hủy.");
  const updated = await tx.shipment.update({
    where: { id },
    data: {
      status,
      shippedAt: status === "SHIPPED" && !shipment.shippedAt ? new Date() : shipment.shippedAt,
      deliveredAt: status === "DELIVERED" && !shipment.deliveredAt ? new Date() : shipment.deliveredAt,
      codStatus: shipment.codStatus === "RECONCILED" ? "RECONCILED" : status === "DELIVERED" && Number(shipment.codAmount) > 0 ? "PENDING" : "NONE",
    },
  });
  if (status === "SHIPPED" && !["COMPLETED", "CANCELLED", "RETURNED"].includes(order.orderStatus)) {
    await tx.order.update({ where: { id: shipment.orderId }, data: { orderStatus: "SHIPPING" } });
  }
  await tx.activityLog.create({ data: { userId, action: "UPDATE_SHIPMENT_STATUS", entityType: "Shipment", entityId: id, description: `Đổi trạng thái vận đơn ${order.orderCode} sang ${status}` } });
  return updated;
}
