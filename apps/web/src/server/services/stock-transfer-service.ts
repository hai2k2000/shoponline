import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { assertPeriodOpen } from "@/server/services/period-lock";
import { lockBranchStock, lockInventoryForUpdate } from "@/server/services/inventory-service";
import { moveBatches } from "@/server/services/batch-service";

export type TransferInput = { id: string | null; fromBranchId: string; toBranchId: string; note: string | null; items: Array<{ productId: string; quantity: number }>; complete: boolean };

export const MAX_TRANSFER_LINES = 500;

function transferCode() {
  const now = new Date(Date.now() + 7 * 3600_000).toISOString();
  return `CH${now.slice(2, 4)}${now.slice(5, 7)}${now.slice(8, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

async function lockTransfer(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "StockTransfer" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu chuyển hàng.");
  return (await tx.stockTransfer.findUnique({ where: { id }, include: { items: true, fromBranch: { select: { name: true } }, toBranch: { select: { name: true } } } }))!;
}

/** Moves stock between two branches. The shop total does not change; each side gets an InventoryTransaction. */
async function moveStock(tx: Prisma.TransactionClient, productId: string, fromId: string, toId: string, quantity: number, note: string) {
  const inventory = await lockInventoryForUpdate(tx, productId);
  // Lock both branch rows in a fixed order to avoid deadlocks between opposite transfers.
  const [first, second] = [fromId, toId].sort();
  const firstQty = await lockBranchStock(tx, first, productId);
  const secondQty = await lockBranchStock(tx, second, productId);
  const fromQty = first === fromId ? firstQty : secondQty;
  const toQty = first === toId ? firstQty : secondQty;
  if (fromQty < quantity) {
    const product = await tx.product.findUnique({ where: { id: productId }, select: { name: true } });
    throw new AdminFormError("BUSINESS_RULE_ERROR", `${product?.name || "Hàng"} ở chi nhánh chuyển chỉ còn ${fromQty}, không đủ ${quantity}.`);
  }
  await moveBatches(tx, productId, fromId, toId, fromQty, toQty, quantity);
  await tx.branchStock.update({ where: { branchId_productId: { branchId: fromId, productId } }, data: { quantity: fromQty - quantity } });
  await tx.branchStock.update({ where: { branchId_productId: { branchId: toId, productId } }, data: { quantity: toQty + quantity } });
  const total = inventory.quantity;
  await tx.inventoryTransaction.createMany({
    data: [
      { productId, branchId: fromId, type: "TRANSFER_OUT", quantity, beforeQuantity: total, afterQuantity: total, note },
      { productId, branchId: toId, type: "TRANSFER_IN", quantity, beforeQuantity: total, afterQuantity: total, note },
    ],
  });
}

export async function saveTransfer(tx: Prisma.TransactionClient, input: TransferInput, userId: string) {
  if (input.fromBranchId === input.toBranchId) throw new AdminFormError("VALIDATION_ERROR", "Chi nhánh chuyển và nhận phải khác nhau.");
  const branches = await tx.branch.findMany({ where: { id: { in: [input.fromBranchId, input.toBranchId] }, status: "ACTIVE" }, select: { id: true } });
  if (branches.length !== 2) throw new AdminFormError("VALIDATION_ERROR", "Chi nhánh không hợp lệ.");
  const merged = new Map<string, number>();
  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) throw new AdminFormError("VALIDATION_ERROR", "Số lượng chuyển phải lớn hơn 0.");
    merged.set(item.productId, (merged.get(item.productId) || 0) + item.quantity);
  }
  if (!merged.size) throw new AdminFormError("VALIDATION_ERROR", "Phiếu cần ít nhất một hàng hóa.");
  if (merged.size > MAX_TRANSFER_LINES) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_TRANSFER_LINES} mặt hàng mỗi phiếu.`);
  const products = await tx.product.count({ where: { id: { in: [...merged.keys()] }, status: { not: "ARCHIVED" }, productType: { in: ["GOODS", "MANUFACTURED"] } } });
  if (products !== merged.size) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có hàng hóa không hợp lệ hoặc đã ngừng kinh doanh.");
  const items = [...merged.entries()].map(([productId, quantity]) => ({ productId, quantity }));
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const data = { fromBranchId: input.fromBranchId, toBranchId: input.toBranchId, note: input.note, totalQuantity };

  let id: string;
  let code: string;
  if (input.id) {
    const current = await lockTransfer(tx, input.id);
    if (current.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ sửa được phiếu tạm.");
    await tx.stockTransferItem.deleteMany({ where: { transferId: current.id } });
    await tx.stockTransfer.update({ where: { id: current.id }, data: { ...data, items: { create: items } } });
    id = current.id;
    code = current.code;
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "StockTransfer", entityId: id, description: `Cập nhật phiếu chuyển hàng ${code}` } });
  } else {
    const created = await tx.stockTransfer.create({ data: { ...data, code: transferCode(), createdById: userId, items: { create: items } } });
    id = created.id;
    code = created.code;
    await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "StockTransfer", entityId: id, description: `Tạo phiếu chuyển hàng ${code} (${totalQuantity} sản phẩm)` } });
  }
  if (input.complete) return completeTransfer(tx, id, userId);
  return { id, code, status: "DRAFT" as const };
}

export async function completeTransfer(tx: Prisma.TransactionClient, id: string, userId: string) {
  const transfer = await lockTransfer(tx, id);
  if (transfer.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", `Phiếu ${transfer.code} đã ${transfer.status === "COMPLETED" ? "hoàn thành" : "bị hủy"}.`);
  const note = `Chuyển hàng ${transfer.code}: ${transfer.fromBranch.name} → ${transfer.toBranch.name}`;
  for (const item of [...transfer.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    await moveStock(tx, item.productId, transfer.fromBranchId, transfer.toBranchId, item.quantity, note);
  }
  await tx.stockTransfer.update({ where: { id }, data: { status: "COMPLETED", completedAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "COMPLETE", entityType: "StockTransfer", entityId: id, description: `Hoàn thành ${note}` } });
  return { id, code: transfer.code, status: "COMPLETED" as const };
}

/** Draft: just cancelled. Completed: stock goes back (needs the receiving branch to still have it). */
export async function cancelTransfer(tx: Prisma.TransactionClient, id: string, userId: string) {
  const transfer = await lockTransfer(tx, id);
  if (transfer.status === "CANCELLED") return { id, code: transfer.code, status: "CANCELLED" as const };
  if (transfer.status === "COMPLETED") {
    await assertPeriodOpen(tx, transfer.completedAt || transfer.createdAt, "phiếu chuyển hàng");
    const note = `Hủy chuyển hàng ${transfer.code}`;
    for (const item of [...transfer.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
      await moveStock(tx, item.productId, transfer.toBranchId, transfer.fromBranchId, item.quantity, note);
    }
  }
  await tx.stockTransfer.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "StockTransfer", entityId: id, description: `Hủy phiếu chuyển hàng ${transfer.code}` } });
  return { id, code: transfer.code, status: "CANCELLED" as const };
}
