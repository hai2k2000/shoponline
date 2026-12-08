import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { importStock } from "@/server/services/inventory-service";
import { assertPeriodOpen } from "@/server/services/period-lock";

export type CreatePurchaseInput = {
  productId: string;
  quantity: number;
  supplierId: string | null;
  costPrice: number;
  shippingFee: number;
  expectedAt: Date | null;
  note: string | null;
};

export function purchaseCode() {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PO${now.toISOString().slice(0, 10).replaceAll("-", "")}${rand}`;
}

async function lockPurchaseOrderForUpdate(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "PurchaseOrder" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn nhập.");
}

export async function createPurchaseOrder(tx: Prisma.TransactionClient, input: CreatePurchaseInput, userId: string, branchId: string | null = null) {
  const product = await tx.product.findUnique({ where: { id: input.productId } });
  if (!product || product.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Sản phẩm không hợp lệ.");

  const costPrice = input.costPrice || Number(product.costPrice);
  const subtotal = costPrice * input.quantity;
  const purchase = await tx.purchaseOrder.create({
    data: {
      code: purchaseCode(),
      supplierId: input.supplierId,
      status: "ORDERED",
      branchId,
      subtotal,
      shippingFee: input.shippingFee,
      total: subtotal + input.shippingFee,
      expectedAt: input.expectedAt,
      note: input.note,
      items: { create: [{ productId: input.productId, productName: product.name, sku: product.sku, quantity: input.quantity, costPrice, total: subtotal }] },
    },
  });
  await tx.activityLog.create({ data: { userId, action: "CREATE_PURCHASE_ORDER", entityType: "PurchaseOrder", entityId: purchase.id, description: `Tạo đơn nhập ${purchase.code}` } });
  return purchase;
}

export async function updatePurchaseOrderStatus(tx: Prisma.TransactionClient, id: string, status: "RECEIVED" | "CANCELLED", userId: string) {
  await lockPurchaseOrderForUpdate(tx, id);
  const purchase = await tx.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
  if (!purchase) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn nhập.");
  if (["RECEIVED", "CANCELLED"].includes(purchase.status)) return purchase;
  await assertPeriodOpen(tx, purchase.createdAt, "đơn nhập hàng");

  if (status === "RECEIVED") {
    for (const item of purchase.items) {
      await importStock(tx, { productId: item.productId, quantity: item.quantity, type: "IMPORT", note: `Nhập kho ${purchase.code}`, branchId: purchase.branchId });
    }
    await tx.purchaseOrder.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date() } });
    await tx.notification.create({
      data: {
        userId,
        level: "SUCCESS",
        title: `Đã nhận hàng ${purchase.code}`,
        message: `Đã nhập ${purchase.items.reduce((sum, item) => sum + item.quantity, 0)} sản phẩm vào kho.`,
        entityType: "PurchaseOrder",
        entityId: purchase.id,
      },
    });
  } else {
    await tx.purchaseOrder.update({ where: { id }, data: { status: "CANCELLED" } });
  }

  await tx.activityLog.create({ data: { userId, action: "UPDATE_PURCHASE_ORDER_STATUS", entityType: "PurchaseOrder", entityId: id, description: `Đổi trạng thái đơn nhập ${purchase.code} sang ${status}` } });
  return purchase;
}
