import { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";
import { codCreateSchema } from "@/lib/delivery-schema";
import { AdminFormError } from "@/lib/admin-form";
import { createCashVoucher } from "./cash-book-service";
import { assertPeriodOpen } from "./period-lock";

const fail = (message: string): never => { throw new AdminFormError("BUSINESS_RULE_ERROR", message); };

export async function createCodReconciliation(tx: Prisma.TransactionClient, input: z.infer<typeof codCreateSchema>, userId: string) {
  if (new Set(input.shipmentIds).size !== input.shipmentIds.length) fail("Không chọn trùng vận đơn.");
  const partner = await tx.deliveryPartner.findUnique({ where: { id: input.partnerId } });
  if (!partner) fail("Không tìm thấy đối tác.");
  await tx.$queryRaw`SELECT id FROM "Shipment" WHERE id IN (${Prisma.join([...input.shipmentIds].sort())}) ORDER BY id FOR UPDATE`;
  const shipments = await tx.shipment.findMany({ where: { id: { in: input.shipmentIds } } });
  if (shipments.length !== input.shipmentIds.length || shipments.some(s => s.partnerId !== input.partnerId || s.status !== "DELIVERED" || s.codStatus !== "PENDING" || s.reconciliationId)) fail("Vận đơn phải đã giao, chờ đối soát, cùng đối tác và chưa thuộc phiếu khác.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(612090015)`;
  const date = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10).replaceAll("-", "");
  const prefix = `DS${date}`;
  const sequence = await tx.codReconciliation.count({ where: { code: { startsWith: prefix } } });
  const totalCod = shipments.reduce((sum, s) => sum.add(s.codAmount), new Prisma.Decimal(0));
  const totalFee = shipments.reduce((sum, s) => sum.add(s.shippingFee), new Prisma.Decimal(0));
  const row = await tx.codReconciliation.create({ data: { code: `${prefix}${String(sequence + 1).padStart(5, "0")}`, partnerId: input.partnerId, fund: input.fund, note: input.note, totalCod, totalFee, amount: totalCod.sub(totalFee), createdById: userId } });
  await tx.shipment.updateMany({ where: { id: { in: input.shipmentIds } }, data: { reconciliationId: row.id } });
  await tx.activityLog.create({ data: { userId, action: "CREATE_COD", entityType: "CodReconciliation", entityId: row.id, description: `Tạo đối soát ${row.code}` } });
  return { id: row.id, code: row.code };
}

export async function actCodReconciliation(tx: Prisma.TransactionClient, id: string, action: "complete" | "cancel", userId: string) {
  const claimed = await tx.codReconciliation.updateMany({ where: { id, status: "DRAFT" }, data: { status: action === "complete" ? "COMPLETED" : "CANCELLED", completedAt: action === "complete" ? new Date() : null } });
  if (claimed.count !== 1) fail("Chỉ có thể hoàn tất hoặc hủy phiếu nháp. Phiếu đã hoàn tất không được hủy hoặc hoàn tất lần nữa.");
  const row = await tx.codReconciliation.findUniqueOrThrow({ where: { id }, include: { partner: true, shipments: true } });
  if (action === "cancel") {
    await tx.shipment.updateMany({ where: { reconciliationId: id }, data: { reconciliationId: null } });
  } else {
    await assertPeriodOpen(tx, new Date(), "đối soát COD");
    const orderIds = [...new Set(row.shipments.map(s => s.orderId))].sort();
    if (!orderIds.length) fail("Phiếu không có vận đơn.");
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id IN (${Prisma.join(orderIds)}) ORDER BY id FOR UPDATE`;
    const fees = new Map<string | null, Prisma.Decimal>();
    for (const shipment of row.shipments) {
      if (shipment.status !== "DELIVERED" || shipment.codStatus !== "PENDING" || shipment.partnerId !== row.partnerId) fail("Vận đơn không còn đủ điều kiện đối soát.");
      const order = await tx.order.findUniqueOrThrow({ where: { id: shipment.orderId }, include: { payments: true } });
      if (["CANCELLED", "RETURNED"].includes(order.orderStatus)) fail(`Đơn ${order.orderCode} đã hủy hoặc trả hàng.`);
      const paid = order.payments.reduce((sum, p) => sum.add(p.amount), new Prisma.Decimal(0));
      if (shipment.codAmount.greaterThan(order.total.sub(paid))) fail(`COD vượt số còn phải thu của đơn ${order.orderCode}.`);
      if (shipment.codAmount.greaterThan(0)) {
        await tx.paymentTransaction.create({ data: { orderId: order.id, amount: shipment.codAmount, method: row.fund === "CASH" ? "CASH" : "TRANSFER", note: `Đối soát COD ${row.code}`, reference: row.code, receivedById: userId } });
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: paid.add(shipment.codAmount).greaterThanOrEqualTo(order.total) ? "PAID" : "PARTIAL" } });
      }
      fees.set(order.branchId, (fees.get(order.branchId) || new Prisma.Decimal(0)).add(shipment.shippingFee));
    }
    for (const [branchId, fee] of fees) if (fee.greaterThan(0)) await createCashVoucher(tx, { type: "PAYMENT", fund: row.fund, category: "Phí giao hàng", amount: fee.toNumber(), partnerName: row.partner.name, note: `Đối soát COD ${row.code}`, occurredAt: null }, userId, { branchId });
    await tx.shipment.updateMany({ where: { reconciliationId: id }, data: { codStatus: "RECONCILED" } });
  }
  await tx.activityLog.create({ data: { userId, action: action === "complete" ? "COMPLETE_COD" : "CANCEL_COD", entityType: "CodReconciliation", entityId: id, description: `${action === "complete" ? "Hoàn tất" : "Hủy"} đối soát ${row.code}` } });
  return { id };
}
