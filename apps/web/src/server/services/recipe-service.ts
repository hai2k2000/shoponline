import type { Prisma, ProductType } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { defaultBranchId, exportAvailableStock, importStock, lockInventoryForUpdate, reserveStock } from "@/server/services/inventory-service";
import { assertPeriodOpen } from "@/server/services/period-lock";
import { averageCost } from "@/server/services/purchase-service";

/* ------------------------------------------------------------------ */
/* Định lượng nguyên liệu và sản xuất (KiotViet: Hàng chế biến, Sản xuất) */
/* ------------------------------------------------------------------ */
// GOODS / MANUFACTURED keep their own stock. PROCESSED dishes have no stock: selling one exports its
// components. SERVICE has no stock at all. Every stock change goes through inventory-service.

export const STOCKED_TYPES: ProductType[] = ["GOODS", "MANUFACTURED"];
export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  GOODS: "Hàng hóa",
  PROCESSED: "Món chế biến",
  MANUFACTURED: "Hàng sản xuất",
  SERVICE: "Dịch vụ",
};
const MAX_COMPONENTS = 30;
const MAX_COMPONENT_QUANTITY = 1_000_000;

/** Số khả dụng hiển thị cho dịch vụ (không giới hạn). */
export const UNTRACKED_STOCK = 999_999;

export const isStocked = (type: ProductType) => STOCKED_TYPES.includes(type);

/** Nguyên liệu trừ kho cho mỗi đơn vị cơ bản đã bán. */
export type StockComponent = { productId: string; quantity: number };

/**
 * Stock to move for one base unit of each product: itself for stocked goods, its components for
 * processed dishes, nothing for services. Also returns the unit cost (recipe cost for dishes).
 */
export async function stockPlans(tx: Prisma.TransactionClient, productIds: string[]) {
  const products = await tx.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, productType: true, costPrice: true, components: { select: { componentId: true, quantity: true, component: { select: { costPrice: true, productType: true } } } } },
  });
  const plans = new Map<string, { type: ProductType; components: StockComponent[] | null; unitCost: number }>();
  for (const product of products) {
    if (product.productType === "PROCESSED") {
      if (!product.components.length) throw new AdminFormError("BUSINESS_RULE_ERROR", `Món ${product.name} chưa có định lượng nguyên liệu.`);
      plans.set(product.id, {
        type: product.productType,
        components: product.components.map((row) => ({ productId: row.componentId, quantity: row.quantity })),
        unitCost: product.components.reduce((sum, row) => sum + Number(row.component.costPrice) * row.quantity, 0),
      });
    } else if (product.productType === "SERVICE") {
      plans.set(product.id, { type: product.productType, components: [], unitCost: Number(product.costPrice) });
    } else {
      plans.set(product.id, { type: product.productType, components: null, unitCost: Number(product.costPrice) });
    }
  }
  return plans;
}

/** Expands sold lines into the stock rows to export (components merged, sorted for a stable lock order). */
export function expandStockLines(lines: Array<{ productId: string; quantity: number; components: StockComponent[] | null }>) {
  const merged = new Map<string, number>();
  for (const line of lines) {
    const rows = line.components === null ? [{ productId: line.productId, quantity: 1 }] : line.components;
    for (const row of rows) merged.set(row.productId, (merged.get(row.productId) || 0) + row.quantity * line.quantity);
  }
  return [...merged.entries()].filter(([, quantity]) => quantity > 0).sort(([a], [b]) => a.localeCompare(b)).map(([productId, quantity]) => ({ productId, quantity }));
}

/** Reads the components snapshot stored on an order line (null = the product itself). */
export function componentsOf(value: unknown): StockComponent[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((row): row is StockComponent => Boolean(row) && typeof row.productId === "string" && Number.isInteger(row.quantity) && row.quantity > 0);
}

export type RecipeInput = { productType: ProductType; components: Array<{ componentId: string; quantity: number }> };

/** Lưu loại hàng và định lượng. Gọi trong transaction lưu hàng hóa. */
export async function saveRecipe(tx: Prisma.TransactionClient, productId: string, input: RecipeInput, userId: string) {
  const product = await tx.product.findUniqueOrThrow({
    where: { id: productId },
    select: { id: true, name: true, productType: true, inventory: { select: { quantity: true, reservedQuantity: true } }, _count: { select: { usedIn: true } } },
  });
  const merged = new Map<string, number>();
  for (const row of input.components) {
    if (!Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > MAX_COMPONENT_QUANTITY) throw new AdminFormError("VALIDATION_ERROR", "Số lượng nguyên liệu phải là số nguyên dương (theo đơn vị cơ bản của nguyên liệu).");
    if (row.componentId === productId) throw new AdminFormError("VALIDATION_ERROR", "Hàng không thể là nguyên liệu của chính nó.");
    merged.set(row.componentId, (merged.get(row.componentId) || 0) + row.quantity);
  }
  if (merged.size > MAX_COMPONENTS) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_COMPONENTS} nguyên liệu.`);
  const needsRecipe = input.productType === "PROCESSED" || input.productType === "MANUFACTURED";
  if (input.productType === "PROCESSED" && !merged.size) throw new AdminFormError("VALIDATION_ERROR", "Món chế biến cần ít nhất một nguyên liệu.");
  if (!needsRecipe && merged.size) throw new AdminFormError("VALIDATION_ERROR", "Chỉ món chế biến và hàng sản xuất có định lượng.");

  if (product.productType !== input.productType) {
    const stockedBefore = isStocked(product.productType);
    if (stockedBefore && !isStocked(input.productType) && ((product.inventory?.quantity || 0) !== 0 || (product.inventory?.reservedQuantity || 0) !== 0)) {
      throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} còn tồn kho. Kiểm kho về 0 trước khi đổi sang ${PRODUCT_TYPE_LABELS[input.productType].toLowerCase()}.`);
    }
    if (!isStocked(input.productType) && product._count.usedIn > 0) {
      throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} đang là nguyên liệu của món khác nên phải có tồn kho.`);
    }
  }

  if (merged.size) {
    const components = await tx.product.findMany({ where: { id: { in: [...merged.keys()] } }, select: { id: true, name: true, status: true, productType: true } });
    if (components.length !== merged.size) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có nguyên liệu không còn tồn tại.");
    const invalid = components.find((component) => component.status === "ARCHIVED" || !isStocked(component.productType));
    if (invalid) throw new AdminFormError("BUSINESS_RULE_ERROR", `${invalid.name} không dùng làm nguyên liệu được (chỉ hàng hóa hoặc hàng sản xuất đang kinh doanh).`);
  }

  const before = await tx.productComponent.findMany({ where: { productId }, select: { componentId: true, quantity: true } });
  await tx.productComponent.deleteMany({ where: { productId } });
  if (merged.size) await tx.productComponent.createMany({ data: [...merged.entries()].map(([componentId, quantity]) => ({ productId, componentId, quantity })) });
  if (input.productType === "PROCESSED") {
    const costs = await tx.product.findMany({ where: { id: { in: [...merged.keys()] } }, select: { id: true, costPrice: true } });
    const cost = costs.reduce((sum, row) => sum + Number(row.costPrice) * (merged.get(row.id) || 0), 0);
    await tx.product.update({ where: { id: productId }, data: { productType: input.productType, costPrice: Math.round(cost) } });
  } else {
    await tx.product.update({ where: { id: productId }, data: { productType: input.productType } });
  }

  const signature = (rows: Array<{ componentId: string; quantity: number }>) => rows.map((row) => `${row.componentId}:${row.quantity}`).sort().join(",");
  const recipeChanged = signature(before) !== signature([...merged.entries()].map(([componentId, quantity]) => ({ componentId, quantity })));
  if (recipeChanged || product.productType !== input.productType) {
    await tx.activityLog.create({
      data: {
        userId,
        action: "UPDATE",
        entityType: "Product",
        entityId: productId,
        description: `Cập nhật định lượng ${product.name}: ${PRODUCT_TYPE_LABELS[input.productType]}, ${merged.size} nguyên liệu`,
      },
    });
  }
}

/** Số món chế biến bán được từ tồn nguyên liệu (min theo từng nguyên liệu). */
export function processedAvailable(components: Array<{ quantity: number; available: number }>) {
  if (!components.length) return 0;
  return Math.max(0, Math.min(...components.map((row) => Math.floor(row.available / row.quantity))));
}

/* ------------------------------ Sản xuất ------------------------------ */

function productionCode() {
  const now = new Date();
  return `PSX${now.toISOString().slice(2, 10).replaceAll("-", "")}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

/** Phiếu sản xuất: xuất nguyên liệu theo định lượng, nhập thành phẩm, cập nhật giá vốn bình quân. */
export async function createProduction(tx: Prisma.TransactionClient, input: { productId: string; quantity: number; note: string | null }, userId: string, currentBranchId: string | null) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 100_000) throw new AdminFormError("VALIDATION_ERROR", "Số lượng sản xuất phải là số nguyên dương.");
  await assertPeriodOpen(tx, new Date(), "phiếu sản xuất");
  const product = await tx.product.findUnique({
    where: { id: input.productId },
    select: { id: true, name: true, sku: true, status: true, productType: true, costPrice: true, components: { select: { componentId: true, quantity: true, component: { select: { name: true, sku: true, costPrice: true } } } } },
  });
  if (!product || product.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Hàng sản xuất không hợp lệ.");
  if (product.productType !== "MANUFACTURED") throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} không phải hàng sản xuất.`);
  if (!product.components.length) throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} chưa có định lượng nguyên liệu.`);
  const branchId = currentBranchId || (await defaultBranchId(tx));
  const code = productionCode();

  const inputs = [...product.components].sort((a, b) => a.componentId.localeCompare(b.componentId)).map((row) => ({
    productId: row.componentId,
    productName: row.component.name,
    sku: row.component.sku,
    quantity: row.quantity * input.quantity,
    unitCost: Number(row.component.costPrice),
  }));
  const totalCost = inputs.reduce((sum, row) => sum + row.unitCost * row.quantity, 0);
  const unitCost = totalCost / input.quantity;

  // Lock order: components (sorted) then the finished product; all go through inventory-service.
  for (const row of inputs) await exportAvailableStock(tx, { productId: row.productId, quantity: row.quantity, type: "PRODUCTION", note: `Xuất nguyên liệu ${code}`, branchId });
  const before = await lockInventoryForUpdate(tx, product.id);
  await importStock(tx, { productId: product.id, quantity: input.quantity, type: "PRODUCTION", note: `Nhập thành phẩm ${code}`, branchId });
  const nextCost = Math.round(averageCost(before.quantity, Number(product.costPrice), input.quantity, unitCost));
  if (nextCost !== Number(product.costPrice)) await tx.product.update({ where: { id: product.id }, data: { costPrice: nextCost } });

  const doc = await tx.stockDocument.create({
    data: {
      code,
      type: "PRODUCTION",
      status: "COMPLETED",
      branchId,
      note: input.note,
      totalQuantity: input.quantity,
      totalValue: totalCost,
      createdById: userId,
      completedAt: new Date(),
      items: {
        create: [
          { productId: product.id, productName: product.name, sku: product.sku, quantity: input.quantity, unitCost, total: totalCost, isOutput: true },
          ...inputs.map((row) => ({ productId: row.productId, productName: row.productName, sku: row.sku, quantity: row.quantity, unitCost: row.unitCost, total: row.unitCost * row.quantity })),
        ],
      },
    },
  });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Production", entityId: doc.id, description: `Sản xuất ${input.quantity} ${product.name} (${code}), xuất ${inputs.length} nguyên liệu` } });
  return { id: doc.id, code };
}

/** Hủy phiếu sản xuất: xuất lại thành phẩm (phải còn đủ tồn), nhập lại nguyên liệu. */
export async function cancelProduction(tx: Prisma.TransactionClient, id: string, userId: string) {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "StockDocument" WHERE id = ${id} FOR UPDATE`;
  if (!locked.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu sản xuất.");
  const doc = await tx.stockDocument.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (doc.type !== "PRODUCTION") throw new AdminFormError("BUSINESS_RULE_ERROR", "Không phải phiếu sản xuất.");
  if (doc.status === "CANCELLED") return { id, code: doc.code };
  await assertPeriodOpen(tx, doc.completedAt || doc.createdAt, "phiếu sản xuất");
  const output = doc.items.find((item) => item.isOutput);
  if (!output) throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu sản xuất thiếu dòng thành phẩm.");
  await exportAvailableStock(tx, { productId: output.productId, quantity: output.quantity, type: "ADJUST", note: `Hủy phiếu sản xuất ${doc.code}`, branchId: doc.branchId });
  for (const item of doc.items.filter((row) => !row.isOutput).sort((a, b) => a.productId.localeCompare(b.productId))) {
    await importStock(tx, { productId: item.productId, quantity: item.quantity, type: "ADJUST", note: `Hủy phiếu sản xuất ${doc.code}`, branchId: doc.branchId });
  }
  await tx.stockDocument.update({ where: { id }, data: { status: "CANCELLED" } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "Production", entityId: id, description: `Hủy phiếu sản xuất ${doc.code}` } });
  return { id, code: doc.code };
}

/* ------------------------- Đơn hàng giữ hàng ------------------------- */

/** Stock rows of a saved order line: its components snapshot, or the product itself. */
export function orderItemStockRows(item: { productId: string | null; quantity: number; stockComponents?: unknown }) {
  if (!item.productId) return [];
  return expandStockLines([{ productId: item.productId, quantity: item.quantity, components: componentsOf(item.stockComponents) }]);
}

/** Giữ hàng cho một dòng đơn (đơn web / đơn admin): món chế biến giữ nguyên liệu. Trả về snapshot và giá vốn. */
export async function reserveForOrderLine(tx: Prisma.TransactionClient, productId: string, quantity: number) {
  const plan = (await stockPlans(tx, [productId])).get(productId);
  if (!plan) throw new AdminFormError("BUSINESS_RULE_ERROR", "Sản phẩm không hợp lệ.");
  for (const row of expandStockLines([{ productId, quantity, components: plan.components }])) await reserveStock(tx, row.productId, row.quantity);
  return { components: plan.components, unitCost: plan.unitCost };
}
