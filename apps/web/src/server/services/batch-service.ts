import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/** Lô gom phần tồn không rõ lô: tồn có trước khi bật quản lý lô, trả hàng, kiểm kho tăng. */
export const NO_LOT = "CHUA-GAN-LO";

export type BatchInput = { code: string; expiryDate: Date | null };
type BatchPart = BatchInput & { quantity: number };
type BatchRow = BatchPart & { id: string };

async function tracksExpiry(tx: Prisma.TransactionClient, productId: string) {
  const product = await tx.product.findUnique({ where: { id: productId }, select: { trackExpiry: true } });
  return !!product?.trackExpiry;
}

/** Lô hết hạn trước đứng trước, lô không hạn cuối cùng (FEFO). */
async function batchRows(tx: Prisma.TransactionClient, productId: string, branchId: string) {
  return tx.$queryRaw<BatchRow[]>`
    SELECT id, code, "expiryDate", quantity FROM "ProductBatch"
    WHERE "productId" = ${productId} AND "branchId" = ${branchId}
    ORDER BY "expiryDate" ASC NULLS LAST, "createdAt" ASC
    FOR UPDATE
  `;
}

async function addToBatch(tx: Prisma.TransactionClient, productId: string, branchId: string, batch: BatchInput, quantity: number) {
  const existing = await tx.productBatch.findUnique({ where: { productId_branchId_code: { productId, branchId, code: batch.code } } });
  if (!existing) {
    await tx.productBatch.create({ data: { productId, branchId, code: batch.code, expiryDate: batch.expiryDate, quantity } });
    return;
  }
  if (batch.expiryDate && existing.expiryDate && existing.expiryDate.getTime() !== batch.expiryDate.getTime()) {
    throw new AdminFormError("VALIDATION_ERROR", `Lô ${batch.code} đã có hạn sử dụng khác.`);
  }
  await tx.productBatch.update({
    where: { id: existing.id },
    data: { quantity: existing.quantity + quantity, expiryDate: existing.expiryDate ?? batch.expiryDate },
  });
}

/** Takes quantity from the given rows in order, returning what came out of each lot. */
async function takeFrom(tx: Prisma.TransactionClient, rows: BatchRow[], quantity: number) {
  const parts: BatchPart[] = [];
  let left = quantity;
  for (const row of rows) {
    if (left === 0) break;
    const take = Math.min(row.quantity, left);
    if (take === 0) continue;
    await tx.productBatch.update({ where: { id: row.id }, data: { quantity: row.quantity - take } });
    parts.push({ code: row.code, expiryDate: row.expiryDate, quantity: take });
    left -= take;
  }
  if (left > 0) throw new AdminFormError("BUSINESS_RULE_ERROR", "Tồn theo lô không đủ để xuất.");
  return parts;
}

/**
 * Locks the lots of one product at one branch and makes them add up to the branch stock:
 * a shortfall goes to NO_LOT (stock from before tracking), an excess is trimmed from the latest lots.
 */
async function lockBatches(tx: Prisma.TransactionClient, productId: string, branchId: string, branchQuantity: number) {
  const rows = await batchRows(tx, productId, branchId);
  const diff = branchQuantity - rows.reduce((sum, row) => sum + row.quantity, 0);
  if (diff === 0) return rows;
  if (diff > 0) await addToBatch(tx, productId, branchId, { code: NO_LOT, expiryDate: null }, diff);
  else await takeFrom(tx, [...rows].reverse(), -diff);
  return batchRows(tx, productId, branchId);
}

/**
 * Keeps lots in step with a branch stock change. Call with the branch row locked, before its quantity changes.
 * Increases go to the given lot (NO_LOT when none); decreases take the earliest expiry first.
 * shortcut: trả hàng và kiểm kho tăng vào NO_LOT chứ không về đúng lô cũ; cần chọn lô khi trả thì thêm lô vào các phiếu đó.
 */
export async function applyBatchDelta(tx: Prisma.TransactionClient, productId: string, branchId: string, branchBefore: number, delta: number, batch?: BatchInput | null) {
  if (delta === 0 || !(await tracksExpiry(tx, productId))) return [];
  const rows = await lockBatches(tx, productId, branchId, branchBefore);
  if (delta > 0) {
    await addToBatch(tx, productId, branchId, batch ?? { code: NO_LOT, expiryDate: null }, delta);
    return [];
  }
  return takeFrom(tx, rows, -delta);
}

/** Chuyển hàng giữa chi nhánh: lô hết hạn trước đi trước, giữ nguyên số lô và hạn ở chi nhánh nhận. */
export async function moveBatches(tx: Prisma.TransactionClient, productId: string, fromId: string, toId: string, fromBefore: number, toBefore: number, quantity: number) {
  if (!(await tracksExpiry(tx, productId))) return;
  await lockBatches(tx, productId, toId, toBefore);
  const parts = await applyBatchDelta(tx, productId, fromId, fromBefore, -quantity);
  for (const part of parts) await addToBatch(tx, productId, toId, part, part.quantity);
}
