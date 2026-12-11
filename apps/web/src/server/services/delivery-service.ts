import type { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { shipmentSaveSchema } from "@/lib/delivery-schema";
import { AdminFormError } from "@/lib/admin-form";
import { openSecrets } from "@/lib/secret-box";
import { createShipment, updateShipmentStatus } from "./shipment-service";
import { deliveryAdapter } from "../integrations/delivery";

export async function saveShipment(tx: Prisma.TransactionClient, input: z.infer<typeof shipmentSaveSchema>, userId: string) {
  const { id, ...fields } = input;
  const data = { ...fields, service: fields.service || null, trackingCode: fields.trackingCode || null, note: fields.note || null, shippedAt: null, deliveredAt: null };
  if (!id) return { id: (await createShipment(tx, data, userId)).id };
  await tx.$queryRaw`SELECT id FROM "Shipment" WHERE id = ${id} FOR UPDATE`;
  const existing = await tx.shipment.findUnique({ where: { id } });
  if (!existing) throw new AdminFormError("NOT_FOUND", "Không tìm thấy vận đơn.");
  if (existing.reconciliationId || existing.codStatus === "RECONCILED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Vận đơn đã thuộc phiếu đối soát, không thể sửa.");
  if (existing.orderId !== input.orderId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không thể đổi đơn hàng của vận đơn.");
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${input.orderId} FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({ where: { id: input.orderId }, include: { payments: true } });
  const due = Math.max(0, Number(order.total) - order.payments.reduce((sum, p) => sum + Number(p.amount), 0));
  const codAmount = input.codAmount ?? Number(existing.codAmount);
  if (codAmount > due) throw new AdminFormError("BUSINESS_RULE_ERROR", `COD vượt số còn phải thu của đơn ${order.orderCode}.`);
  const partner = input.partnerId ? await tx.deliveryPartner.findUnique({ where: { id: input.partnerId } }) : null;
  if (input.partnerId && (!partner || partner.status !== "ACTIVE")) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đối tác không hoạt động.");
  const carrier = partner?.name || input.carrier;
  if (!carrier) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên đơn vị giao khác.");
  await tx.shipment.update({ where: { id }, data: { ...data, codAmount, carrier, shippedAt: existing.shippedAt, deliveredAt: existing.deliveredAt } });
  await updateShipmentStatus(tx, id, input.status, userId);
  await tx.activityLog.create({ data: { userId, action: "UPDATE_SHIPMENT", entityType: "Shipment", entityId: id, description: `Sửa vận đơn ${order.orderCode}` } });
  return { id };
}

export async function pushShipment(id: string, mock: boolean, userId: string) {
  const shipment = await prisma.shipment.findUnique({ where: { id }, include: { partner: true } });
  if (!shipment?.partner) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chọn đối tác trước khi đẩy đơn.");
  if (shipment.partner.status !== "ACTIVE" || shipment.reconciliationId || !["PENDING", "PACKED"].includes(shipment.status)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Vận đơn không còn đủ điều kiện đẩy sang đối tác.");
  if (shipment.trackingCode) throw new AdminFormError("BUSINESS_RULE_ERROR", "Vận đơn đã có mã theo dõi.");
  const result = await deliveryAdapter(mock ? "MOCK" : shipment.partner.type).createShipment({ ...shipment, codAmount: Number(shipment.codAmount), config: openSecrets(shipment.partner.config) || {} });
  return prisma.$transaction(async tx => {
    const changed = await tx.shipment.updateMany({ where: { id, updatedAt: shipment.updatedAt, trackingCode: null, reconciliationId: null }, data: { trackingCode: result.trackingCode } });
    if (!changed.count) throw new AdminFormError("BUSINESS_RULE_ERROR", "Vận đơn vừa thay đổi. Vui lòng tải lại.");
    await tx.activityLog.create({ data: { userId, action: "PUSH_SHIPMENT", entityType: "Shipment", entityId: id, description: `Đẩy vận đơn ${mock ? "MOCK" : shipment.partner!.name}: ${result.trackingCode}` } });
    return result;
  });
}
