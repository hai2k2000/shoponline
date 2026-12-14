import type { CashFund, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { createDebt } from "@/server/services/debt-service";
import { importStock, lockInventoryForUpdate } from "@/server/services/inventory-service";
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
  if (product.productType === "PROCESSED" || product.productType === "SERVICE") throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} không có tồn kho riêng nên không nhập hàng được.`);

  const costPrice = input.costPrice || Number(product.costPrice);
  const subtotal = costPrice * input.quantity;
  const purchase = await tx.purchaseOrder.create({
    data: {
      code: purchaseCode(),
      supplierId: input.supplierId,
      status: "ORDERED",
      branchId,
      createdById: userId,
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

export type PurchaseLine = { productId: string; quantity: number; costPrice: number; batchCode?: string | null; expiryDate?: Date | null };
export type SavePurchaseInput = {
  id: string | null;
  supplierId: string | null;
  items: PurchaseLine[];
  discount: number;
  shippingFee: number;
  expectedAt: Date | null;
  note: string | null;
  /** Receive right away (phiếu nhập hoàn thành) instead of keeping it as ordered. */
  receive: ReceivePayment | null;
};
/** legacy: old one-step "Nhận hàng" form, which never recorded payment; unpaid amounts without a supplier are allowed there. */
export type ReceivePayment = { paidAmount: number; fund: CashFund; legacy?: boolean };

export const MAX_PURCHASE_LINES = 300;

function round(value: number) {
  return Math.round(value);
}

/** Totals of a purchase: subtotal − discount + import costs. */
export function purchaseTotals(items: Array<{ quantity: number; costPrice: number }>, discount: number, shippingFee: number) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.costPrice, 0);
  if (discount < 0 || discount > subtotal) throw new AdminFormError("VALIDATION_ERROR", "Giảm giá phải từ 0 đến tổng tiền hàng.");
  if (shippingFee < 0) throw new AdminFormError("VALIDATION_ERROR", "Chi phí nhập hàng không được âm.");
  return { subtotal, total: subtotal - discount + shippingFee };
}

/** Landed unit cost of one line: its share of the discount comes off, its share of the import costs goes on (by value). */
export function landedUnitCost(line: { quantity: number; costPrice: number }, subtotal: number, discount: number, shippingFee: number) {
  if (subtotal <= 0 || line.quantity <= 0) return line.costPrice;
  const value = line.quantity * line.costPrice;
  return (value - (discount * value) / subtotal + (shippingFee * value) / subtotal) / line.quantity;
}

/** Moving average cost (giá vốn bình quân gia quyền). Old stock at or below zero does not weigh in. */
export function averageCost(oldQuantity: number, oldCost: number, quantity: number, unitCost: number) {
  const base = Math.max(0, oldQuantity);
  if (base + quantity <= 0) return unitCost;
  return (base * oldCost + quantity * unitCost) / (base + quantity);
}

export async function savePurchase(tx: Prisma.TransactionClient, input: SavePurchaseInput, userId: string, branchId: string | null) {
  const merged = new Map<string, PurchaseLine>();
  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) throw new AdminFormError("VALIDATION_ERROR", "Số lượng nhập phải lớn hơn 0.");
    if (!(item.costPrice >= 0)) throw new AdminFormError("VALIDATION_ERROR", "Giá nhập không hợp lệ.");
    const batchCode = item.batchCode?.trim().toUpperCase() || null;
    const key = `${item.productId}|${batchCode ?? ""}`;
    const current = merged.get(key);
    if (current && current.costPrice !== item.costPrice) throw new AdminFormError("VALIDATION_ERROR", "Một mặt hàng xuất hiện hai lần với giá nhập khác nhau.");
    if (current && current.expiryDate?.getTime() !== item.expiryDate?.getTime()) throw new AdminFormError("VALIDATION_ERROR", `Lô ${batchCode} xuất hiện hai lần với hạn sử dụng khác nhau.`);
    merged.set(key, { ...item, batchCode, quantity: (current?.quantity || 0) + item.quantity });
  }
  if (!merged.size) throw new AdminFormError("VALIDATION_ERROR", "Phiếu nhập cần ít nhất một mặt hàng.");
  if (merged.size > MAX_PURCHASE_LINES) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_PURCHASE_LINES} mặt hàng mỗi phiếu.`);
  const productIds = [...new Set([...merged.values()].map((line) => line.productId))];
  const products = await tx.product.findMany({ where: { id: { in: productIds }, status: { not: "ARCHIVED" }, productType: { in: ["GOODS", "MANUFACTURED"] } }, select: { id: true, name: true, sku: true, trackExpiry: true } });
  if (products.length !== productIds.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có hàng hóa không hợp lệ hoặc đã ngừng kinh doanh.");
  if (input.supplierId) {
    const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, status: { not: "ARCHIVED" } }, select: { id: true } });
    if (!supplier) throw new AdminFormError("VALIDATION_ERROR", "Nhà cung cấp không hợp lệ.");
  }
  const lines = [...merged.values()];
  const { subtotal, total } = purchaseTotals(lines, input.discount, input.shippingFee);
  const items = lines.map((line) => {
    const product = products.find((row) => row.id === line.productId)!;
    if (product.trackExpiry && (!line.batchCode || !line.expiryDate)) throw new AdminFormError("VALIDATION_ERROR", `${product.name} quản lý theo lô: cần nhập số lô và hạn sử dụng.`);
    const batch = product.trackExpiry ? { batchCode: line.batchCode, expiryDate: line.expiryDate } : {};
    return { productId: line.productId, productName: product.name, sku: product.sku, quantity: line.quantity, costPrice: line.costPrice, total: line.quantity * line.costPrice, ...batch };
  });
  const data = { supplierId: input.supplierId, subtotal, discount: input.discount, shippingFee: input.shippingFee, total, expectedAt: input.expectedAt, note: input.note };

  let id: string;
  if (input.id) {
    await lockPurchaseOrderForUpdate(tx, input.id);
    const current = await tx.purchaseOrder.findUnique({ where: { id: input.id } });
    if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn nhập.");
    if (!["DRAFT", "ORDERED"].includes(current.status)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ sửa được đơn nhập chưa nhận hàng.");
    await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: current.id } });
    await tx.purchaseOrder.update({ where: { id: current.id }, data: { ...data, status: "ORDERED", items: { create: items } } });
    id = current.id;
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "PurchaseOrder", entityId: id, description: `Cập nhật đơn nhập ${current.code}` } });
  } else {
    const created = await tx.purchaseOrder.create({ data: { ...data, code: purchaseCode(), status: "ORDERED", branchId, createdById: userId, items: { create: items } } });
    id = created.id;
    await tx.activityLog.create({ data: { userId, action: "CREATE_PURCHASE_ORDER", entityType: "PurchaseOrder", entityId: id, description: `Tạo đơn nhập ${created.code} (${items.length} mặt hàng, ${total.toLocaleString("vi-VN")})` } });
  }
  if (input.receive) return receivePurchase(tx, id, input.receive, userId);
  return tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
}

/**
 * Nhận hàng: cộng tồn (chi nhánh của phiếu), cập nhật giá vốn bình quân theo giá nhập đã phân bổ giảm giá và chi phí,
 * lập phiếu chi cho phần đã trả và ghi công nợ nhà cung cấp cho phần còn lại.
 */
export async function receivePurchase(tx: Prisma.TransactionClient, id: string, payment: ReceivePayment, userId: string) {
  await lockPurchaseOrderForUpdate(tx, id);
  const purchase = await tx.purchaseOrder.findUnique({ where: { id }, include: { items: true, supplier: { select: { name: true } } } });
  if (!purchase) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn nhập.");
  if (purchase.status === "RECEIVED") return purchase;
  if (purchase.status === "CANCELLED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn nhập đã hủy.");
  await assertPeriodOpen(tx, new Date(), "đơn nhập hàng");
  const total = Number(purchase.total);
  const paid = round(payment.paidAmount);
  if (paid < 0 || paid > total) throw new AdminFormError("VALIDATION_ERROR", "Tiền trả nhà cung cấp phải từ 0 đến tổng phiếu nhập.");
  if (paid < total && !purchase.supplierId && !payment.legacy) throw new AdminFormError("VALIDATION_ERROR", "Đơn chưa có nhà cung cấp nên cần trả đủ để không mất dấu công nợ.");

  const subtotal = Number(purchase.subtotal);
  const discount = Number(purchase.discount);
  const shippingFee = Number(purchase.shippingFee);
  for (const item of [...purchase.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    const before = await lockInventoryForUpdate(tx, item.productId);
    const product = await tx.product.findUniqueOrThrow({ where: { id: item.productId }, select: { costPrice: true, soldByWeight: true } });
    const unitCost = landedUnitCost({ quantity: item.quantity, costPrice: Number(item.costPrice) }, subtotal, discount, shippingFee);
    const average = averageCost(before.quantity, Number(product.costPrice), item.quantity, unitCost);
    // Hàng cân lưu giá theo gram: làm tròn tới đồng theo kg.
    const nextCost = product.soldByWeight ? Math.round(average * 1000) / 1000 : round(average);
    const batch = item.batchCode ? { code: item.batchCode, expiryDate: item.expiryDate } : null;
    await importStock(tx, { productId: item.productId, quantity: item.quantity, type: "IMPORT", note: `Nhập kho ${purchase.code}`, branchId: purchase.branchId, batch });
    if (nextCost !== Number(product.costPrice)) await tx.product.update({ where: { id: item.productId }, data: { costPrice: nextCost } });
  }

  const remaining = total - paid;
  let debtId: string | null = null;
  if (remaining > 0 && purchase.supplierId) {
    const debt = await createDebt(tx, { type: "SUPPLIER", amount: remaining, paidAmount: 0, dueDate: null, note: `Nợ nhập hàng ${purchase.code}`, customerId: null, supplierId: purchase.supplierId }, userId);
    debtId = debt.id;
  }
  if (paid > 0) {
    const voucher = await createCashVoucher(tx, { type: "PAYMENT", fund: payment.fund, category: "Trả tiền nhập hàng", amount: paid, partnerName: purchase.supplier?.name || null, note: `Trả tiền đơn nhập ${purchase.code}`, occurredAt: null }, userId, { supplierId: purchase.supplierId, branchId: purchase.branchId });
    await tx.cashVoucher.update({ where: { id: voucher.id }, data: { purchaseOrderId: purchase.id } });
  }
  const received = await tx.purchaseOrder.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date(), paidAmount: paid, debtId } });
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
  const debtText = debtId ? `, ghi nợ ${remaining.toLocaleString("vi-VN")}` : "";
  await tx.activityLog.create({ data: { userId, action: "UPDATE_PURCHASE_ORDER_STATUS", entityType: "PurchaseOrder", entityId: id, description: `Nhận hàng ${purchase.code}: trả ${paid.toLocaleString("vi-VN")}${debtText}` } });
  return received;
}

export async function updatePurchaseOrderStatus(tx: Prisma.TransactionClient, id: string, status: "RECEIVED" | "CANCELLED", userId: string) {
  if (status === "RECEIVED") return receivePurchase(tx, id, { paidAmount: 0, fund: "CASH", legacy: true }, userId);
  await lockPurchaseOrderForUpdate(tx, id);
  const purchase = await tx.purchaseOrder.findUnique({ where: { id } });
  if (!purchase) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn nhập.");
  if (["RECEIVED", "CANCELLED"].includes(purchase.status)) return purchase;
  await assertPeriodOpen(tx, purchase.createdAt, "đơn nhập hàng");
  const cancelled = await tx.purchaseOrder.update({ where: { id }, data: { status: "CANCELLED" } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE_PURCHASE_ORDER_STATUS", entityType: "PurchaseOrder", entityId: id, description: `Hủy đơn nhập ${purchase.code}` } });
  return cancelled;
}
