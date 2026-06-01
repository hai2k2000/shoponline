import type { InventoryTransactionType, Prisma } from "@prisma/client";
import { AdminFormError } from "@/lib/admin-form";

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
};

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
  return rows[0];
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

  await tx.inventory.update({ where: { productId: input.productId }, data: { quantity: afterQuantity } });
  await tx.inventoryTransaction.create({
    data: {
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
  await tx.inventory.update({ where: { productId: input.productId }, data: { quantity: afterQuantity } });
  await tx.inventoryTransaction.create({
    data: {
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
  await tx.inventory.update({
    where: { productId: input.productId },
    data: {
      quantity: afterQuantity,
      reservedQuantity: inventory.reservedQuantity - input.quantity,
    },
  });
  await tx.inventoryTransaction.create({
    data: {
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

export async function adjustStock(tx: Prisma.TransactionClient, productId: string, actualQuantity: number, note: string | null) {
  const inventory = await lockInventoryForUpdate(tx, productId);
  if (actualQuantity < inventory.reservedQuantity) {
    throw new AdminFormError("BUSINESS_RULE_ERROR", "Tồn thực tế không được nhỏ hơn số lượng đang giữ.");
  }

  const delta = Math.abs(actualQuantity - inventory.quantity);
  await tx.inventory.update({ where: { productId }, data: { quantity: actualQuantity } });
  await tx.inventoryTransaction.create({
    data: {
      productId,
      type: "ADJUST",
      quantity: delta,
      beforeQuantity: inventory.quantity,
      afterQuantity: actualQuantity,
      note,
    },
  });

  return { beforeQuantity: inventory.quantity, afterQuantity: actualQuantity };
}

export async function mutateInventory(tx: Prisma.TransactionClient, input: InventoryMutationInput, userId: string) {
  const product = await tx.product.findUnique({ where: { id: input.productId } });
  if (!product || product.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Sản phẩm không hợp lệ.");

  const note = input.note || (input.mode === "adjust" ? "Điều chỉnh tồn kho" : null);

  if (input.mode === "import") {
    await importStock(tx, { productId: input.productId, quantity: input.quantity, type: "IMPORT", note });
    await tx.activityLog.create({ data: { userId, action: "IMPORT_STOCK", entityType: "Product", entityId: input.productId, description: `Nhập kho ${input.quantity}` } });
    return;
  }

  if (input.mode === "export") {
    await exportAvailableStock(tx, { productId: input.productId, quantity: input.quantity, type: "EXPORT", note });
    await tx.activityLog.create({ data: { userId, action: "EXPORT_STOCK", entityType: "Product", entityId: input.productId, description: `Xuất kho ${input.quantity}` } });
    return;
  }

  const result = await adjustStock(tx, input.productId, input.actualQuantity, note);
  await tx.activityLog.create({ data: { userId, action: "ADJUST_STOCK", entityType: "Product", entityId: input.productId, description: `Điều chỉnh tồn từ ${result.beforeQuantity} thành ${result.afterQuantity}` } });
}
