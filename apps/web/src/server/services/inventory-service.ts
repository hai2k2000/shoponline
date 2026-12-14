import type { InventoryTransactionType, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { applyBatchDelta, type BatchInput } from "@/server/services/batch-service";

export type InventoryMutationInput =
  | { mode: "import"; productId: string; quantity: number; note: string | null }
  | { mode: "export"; productId: string; quantity: number; note: string | null }
  | { mode: "adjust"; productId: string; actualQuantity: number; note: string | null };

type LockedInventory = {
  quantity: number;
  reservedQuantity: number;
};

type StockTransactionInput = {
  productId: string;
  quantity: number;
  type: InventoryTransactionType;
  note: string | null;
  /** Chi nhánh có hàng thay đổi. Bỏ trống = chi nhánh mặc định. */
  branchId?: string | null;
  /** Lô nhận hàng (chỉ hàng quản lý lô, khi nhập). */
  batch?: BatchInput | null;
};

/** Default branch id, used when a stock change has no branch context (web orders, legacy callers). */
export async function defaultBranchId(tx: Prisma.TransactionClient) {
  const branch = await tx.branch.findFirst({ where: { isDefault: true, status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { id: true } })
    ?? await tx.branch.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!branch) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa có chi nhánh nào đang hoạt động.");
  return branch.id;
}

/** Locks and returns the branch stock row (created at 0). Call after lockInventoryForUpdate so the product lock comes first. */
export async function lockBranchStock(tx: Prisma.TransactionClient, branchId: string, productId: string) {
  await tx.branchStock.upsert({ where: { branchId_productId: { branchId, productId } }, update: {}, create: { branchId, productId, quantity: 0 } });
  const rows = await tx.$queryRaw<Array<{ quantity: number }>>`
    SELECT quantity FROM "BranchStock" WHERE "branchId" = ${branchId} AND "productId" = ${productId} FOR UPDATE
  `;
  return rows[0]?.quantity ?? 0;
}

/** Applies a signed change to one branch; never lets it go negative. Returns the branch id used. */
async function applyBranchDelta(tx: Prisma.TransactionClient, productId: string, branchId: string | null | undefined, delta: number, batch?: BatchInput | null) {
  const id = branchId || (await defaultBranchId(tx));
  const current = await lockBranchStock(tx, id, productId);
  if (current + delta < 0) {
    const branch = await tx.branch.findUnique({ where: { id }, select: { name: true } });
    throw new AdminFormError("BUSINESS_RULE_ERROR", `Tồn tại ${branch?.name || "chi nhánh"} chỉ còn ${current}, không đủ để xuất.`);
  }
  await applyBatchDelta(tx, productId, id, current, delta, batch);
  await tx.branchStock.update({ where: { branchId_productId: { branchId: id, productId } }, data: { quantity: current + delta } });
  return id;
}

export async function lockInventoryForUpdate(tx: Prisma.TransactionClient, productId: string) {
  await tx.inventory.upsert({
    where: { productId },
    update: {},
    create: { productId, quantity: 0, reservedQuantity: 0 },
  });

  const rows = await tx.$queryRaw<LockedInventory[]>`
    SELECT quantity, "reservedQuantity"
    FROM "Inventory"
    WHERE "productId" = ${productId}
    FOR UPDATE
  `;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy tồn kho sản phẩm.");
  await allocateUnassignedStock(tx, productId, rows[0].quantity);
  return rows[0];
}

/**
 * Stock written outside the branch-aware helpers (old imports, manual SQL) has no branch yet.
 * Give any such remainder to the default branch so branch totals always add up to the shop total.
 */
async function allocateUnassignedStock(tx: Prisma.TransactionClient, productId: string, total: number) {
  const [{ sum }] = await tx.$queryRaw<Array<{ sum: number | null }>>`SELECT SUM(quantity)::int AS sum FROM "BranchStock" WHERE "productId" = ${productId}`;
  const missing = total - (sum ?? 0);
  if (missing <= 0) return;
  const branchId = await defaultBranchId(tx);
  await tx.branchStock.upsert({ where: { branchId_productId: { branchId, productId } }, update: { quantity: { increment: missing } }, create: { branchId, productId, quantity: missing } });
}

export async function reserveStock(tx: Prisma.TransactionClient, productId: string, quantity: number) {
  const inventory = await lockInventoryForUpdate(tx, productId);
  if (inventory.quantity - inventory.reservedQuantity < quantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Không đủ tồn khả dụng để giữ hàng.");
  }

  await tx.inventory.update({
    where: { productId },
    data: { reservedQuantity: inventory.reservedQuantity + quantity },
  });
}

export async function releaseReservedStock(tx: Prisma.TransactionClient, productId: string, quantity: number) {
  const inventory = await lockInventoryForUpdate(tx, productId);
  if (inventory.reservedQuantity < quantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Số lượng giữ hàng không khớp tồn kho, cần kiểm tra lại trước khi xả giữ hàng.");
  }

  await tx.inventory.update({
    where: { productId },
    data: { reservedQuantity: inventory.reservedQuantity - quantity },
  });
}

export async function importStock(tx: Prisma.TransactionClient, input: StockTransactionInput) {
  const inventory = await lockInventoryForUpdate(tx, input.productId);
  const afterQuantity = inventory.quantity + input.quantity;
  const branchId = await applyBranchDelta(tx, input.productId, input.branchId, input.quantity, input.batch);

  await tx.inventory.update({ where: { productId: input.productId }, data: { quantity: afterQuantity } });
  await tx.inventoryTransaction.create({
    data: {
      branchId,
      productId: input.productId,
      type: input.type,
      quantity: input.quantity,
      beforeQuantity: inventory.quantity,
      afterQuantity,
      note: input.note,
    },
  });

  return { beforeQuantity: inventory.quantity, afterQuantity };
}

export async function exportAvailableStock(tx: Prisma.TransactionClient, input: StockTransactionInput) {
  const inventory = await lockInventoryForUpdate(tx, input.productId);
  if (inventory.quantity - inventory.reservedQuantity < input.quantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Không đủ tồn khả dụng để xuất kho.");
  }

  const afterQuantity = inventory.quantity - input.quantity;
  const branchId = await applyBranchDelta(tx, input.productId, input.branchId, -input.quantity);
  await tx.inventory.update({ where: { productId: input.productId }, data: { quantity: afterQuantity } });
  await tx.inventoryTransaction.create({
    data: {
      branchId,
      productId: input.productId,
      type: input.type,
      quantity: input.quantity,
      beforeQuantity: inventory.quantity,
      afterQuantity,
      note: input.note,
    },
  });

  return { beforeQuantity: inventory.quantity, afterQuantity };
}

export async function exportReservedStock(tx: Prisma.TransactionClient, input: StockTransactionInput) {
  const inventory = await lockInventoryForUpdate(tx, input.productId);
  if (inventory.quantity < input.quantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Không đủ tồn để hoàn tất đơn.");
  }
  if (inventory.reservedQuantity < input.quantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Số lượng giữ hàng không đủ để hoàn tất đơn, cần kiểm tra lại tồn kho.");
  }

  const afterQuantity = inventory.quantity - input.quantity;
  const branchId = await applyBranchDelta(tx, input.productId, input.branchId, -input.quantity);
  await tx.inventory.update({
    where: { productId: input.productId },
    data: {
      quantity: afterQuantity,
      reservedQuantity: inventory.reservedQuantity - input.quantity,
    },
  });
  await tx.inventoryTransaction.create({
    data: {
      branchId,
      productId: input.productId,
      type: input.type,
      quantity: input.quantity,
      beforeQuantity: inventory.quantity,
      afterQuantity,
      note: input.note,
    },
  });

  return { beforeQuantity: inventory.quantity, afterQuantity };
}

/**
 * Sets the counted quantity of one branch (default branch when none given).
 * The shop total moves by the same difference. Returns the branch's before/after.
 */
export async function adjustStock(tx: Prisma.TransactionClient, productId: string, actualQuantity: number, note: string | null, branchId?: string | null) {
  const inventory = await lockInventoryForUpdate(tx, productId);
  const id = branchId || (await defaultBranchId(tx));
  const branchBefore = await lockBranchStock(tx, id, productId);
  if (actualQuantity === branchBefore) return { beforeQuantity: branchBefore, afterQuantity: actualQuantity };
  const totalAfter = inventory.quantity - branchBefore + actualQuantity;
  if (actualQuantity < 0 || totalAfter < inventory.reservedQuantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Tồn thực tế không được nhỏ hơn số lượng đang giữ.");
  }

  await applyBatchDelta(tx, productId, id, branchBefore, actualQuantity - branchBefore);
  await tx.branchStock.update({ where: { branchId_productId: { branchId: id, productId } }, data: { quantity: actualQuantity } });
  await tx.inventory.update({ where: { productId }, data: { quantity: totalAfter } });
  await tx.inventoryTransaction.create({
    data: {
      branchId: id,
      productId,
      type: "ADJUST",
      quantity: Math.abs(actualQuantity - branchBefore),
      beforeQuantity: inventory.quantity,
      afterQuantity: totalAfter,
      note,
    },
  });

  return { beforeQuantity: branchBefore, afterQuantity: actualQuantity };
}

export async function mutateInventory(tx: Prisma.TransactionClient, input: InventoryMutationInput, userId: string, branchId: string | null = null) {
  const product = await tx.product.findUnique({ where: { id: input.productId } });
  if (!product || product.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Sản phẩm không hợp lệ.");

  const note = input.note || (input.mode === "adjust" ? "Điều chỉnh tồn kho" : null);

  if (input.mode === "import") {
    await importStock(tx, { productId: input.productId, quantity: input.quantity, type: "IMPORT", note, branchId });
    await tx.activityLog.create({ data: { userId, action: "IMPORT_STOCK", entityType: "Product", entityId: input.productId, description: `Nhập kho ${input.quantity}` } });
    return;
  }

  if (input.mode === "export") {
    await exportAvailableStock(tx, { productId: input.productId, quantity: input.quantity, type: "EXPORT", note, branchId });
    await tx.activityLog.create({ data: { userId, action: "EXPORT_STOCK", entityType: "Product", entityId: input.productId, description: `Xuất kho ${input.quantity}` } });
    return;
  }

  const result = await adjustStock(tx, input.productId, input.actualQuantity, note, branchId);
  await tx.activityLog.create({ data: { userId, action: "ADJUST_STOCK", entityType: "Product", entityId: input.productId, description: `Điều chỉnh tồn từ ${result.beforeQuantity} thành ${result.afterQuantity}` } });
}

/** Read-side view of one branch's stock; unassigned stock counts toward the default branch (see allocateUnassignedStock). */
export function branchQuantityOf(stocks: Array<{ branchId: string; quantity: number }>, branchId: string | null | undefined, defaultId: string, total: number) {
  const own = stocks.find((row) => row.branchId === branchId)?.quantity || 0;
  if (branchId !== defaultId) return own;
  const assigned = stocks.reduce((sum, row) => sum + row.quantity, 0);
  return own + Math.max(0, total - assigned);
}
