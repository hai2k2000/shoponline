import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { branchQuantityOf, defaultBranchId } from "@/server/services/inventory-service";
import { productSalesReport, type Bounds } from "@/server/services/kv-report-service";

/**
 * Báo cáo thời trang.
 * - Số lượng bán = bán − trả (đơn trả cả hóa đơn và trả tại quầy), cùng quy ước với Báo cáo hàng hóa.
 * - Tồn = tồn của chi nhánh đang chọn, hoặc tồn tổng cửa hàng.
 * - Hàng cha có biến thể không giữ tồn riêng nên không tính ở báo cáo chậm bán / dự kiến hết hàng.
 */

type Db = PrismaClient;
const DAY_MS = 86_400_000;

async function netSold(db: Db, bounds: Bounds, branchId: string | null) {
  const rows = await productSalesReport(db, bounds, branchId);
  return new Map(rows.filter((row) => row.productId).map((row) => [row.productId, row.quantity - row.returnedQuantity]));
}

async function stockOf(db: Db, branchId: string | null, products: Array<{ id: string; branchStocks: Array<{ branchId: string; quantity: number }>; inventory: { quantity: number } | null }>) {
  const defaultId = branchId ? await db.$transaction((tx) => defaultBranchId(tx)) : "";
  return new Map(products.map((product) => {
    const total = product.inventory?.quantity || 0;
    return [product.id, branchId ? branchQuantityOf(product.branchStocks, branchId, defaultId, total) : total];
  }));
}

// ---------------------------------------------------------------- Màu × Size

export type VariantParentRow = { id: string; name: string; sku: string; variants: number; sold: number; stock: number };
export type VariantMatrix = { rowKey: string; colKey: string | null; rows: string[]; cols: string[]; sold: number[][]; stock: number[][] };

function attributesOf(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, String(item ?? "")])) : {};
}

/** Bảng chéo: hàng theo "Màu" (hoặc thuộc tính đầu tiên), cột theo "Size" (hoặc thuộc tính thứ hai). */
export function buildMatrix(variants: Array<{ id: string; attributes: unknown }>, sold: Map<string, number>, stock: Map<string, number>): VariantMatrix {
  const attrs = variants.map((variant) => ({ id: variant.id, values: attributesOf(variant.attributes) }));
  const keys = [...new Set(attrs.flatMap((item) => Object.keys(item.values)))];
  const rowKey = keys.includes("Màu") ? "Màu" : keys[0] || "Biến thể";
  const colKey = keys.includes("Size") ? "Size" : keys.find((key) => key !== rowKey) || null;
  const rows: string[] = [];
  const cols: string[] = [];
  for (const item of attrs) {
    const row = item.values[rowKey] || "(Khác)";
    const col = colKey ? item.values[colKey] || "(Khác)" : "Tất cả";
    if (!rows.includes(row)) rows.push(row);
    if (!cols.includes(col)) cols.push(col);
  }
  const grid = () => rows.map(() => cols.map(() => 0));
  const matrix = { rowKey, colKey, rows, cols, sold: grid(), stock: grid() };
  for (const item of attrs) {
    const r = rows.indexOf(item.values[rowKey] || "(Khác)");
    const c = cols.indexOf(colKey ? item.values[colKey] || "(Khác)" : "Tất cả");
    matrix.sold[r][c] += sold.get(item.id) || 0;
    matrix.stock[r][c] += stock.get(item.id) || 0;
  }
  return matrix;
}

export async function variantReport(db: Db, bounds: Bounds, branchId: string | null, parentId: string | null) {
  const parents = await db.product.findMany({
    where: { status: { not: "ARCHIVED" }, variants: { some: {} } },
    select: { id: true, name: true, sku: true, variants: { where: { status: { not: "ARCHIVED" } }, select: { id: true, attributes: true, inventory: { select: { quantity: true } }, branchStocks: { select: { branchId: true, quantity: true } } } } },
  });
  const sold = await netSold(db, bounds, branchId);
  const stock = await stockOf(db, branchId, parents.flatMap((parent) => parent.variants));
  const list: VariantParentRow[] = parents
    .map((parent) => ({
      id: parent.id,
      name: parent.name,
      sku: parent.sku,
      variants: parent.variants.length,
      sold: parent.variants.reduce((sum, variant) => sum + (sold.get(variant.id) || 0), 0),
      stock: parent.variants.reduce((sum, variant) => sum + (stock.get(variant.id) || 0), 0),
    }))
    .sort((left, right) => right.sold - left.sold || left.name.localeCompare(right.name, "vi"));
  const selected = parents.find((parent) => parent.id === parentId) ?? parents.find((parent) => parent.id === list[0]?.id) ?? null;
  return { parents: list, selected: selected ? { id: selected.id, name: selected.name, sku: selected.sku, matrix: buildMatrix(selected.variants, sold, stock) } : null };
}

// ---------------------------------------------------------------- Chậm bán, dự kiến hết hàng

export type StockHealthRow = {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  stock: number;
  stockValue: number;
  sold: number;
  perDay: number;
  daysLeft: number | null;
  outDate: Date | null;
  minStock: number;
  maxStock: number | null;
  lastSoldAt: Date | null;
  status: "OUT" | "LOW" | "SOON" | "OVER" | "OK";
};

export const STOCK_STATUS_LABELS: Record<StockHealthRow["status"], string> = { OUT: "Hết hàng", LOW: "Dưới định mức", SOON: "Sắp hết", OVER: "Vượt định mức", OK: "Bình thường" };

export function stockStatus(stock: number, minStock: number, maxStock: number | null, daysLeft: number | null, soonDays: number): StockHealthRow["status"] {
  if (stock <= 0) return "OUT";
  if (stock < minStock) return "LOW";
  if (daysLeft !== null && daysLeft < soonDays) return "SOON";
  if (maxStock !== null && stock > maxStock) return "OVER";
  return "OK";
}

/** Tốc độ bán trong `days` ngày gần nhất (tính đến hiện tại), tồn hiện tại, ngày bán gần nhất. */
export async function stockHealthReport(db: Db, branchId: string | null, days: number, soonDays = 7, now = new Date()) {
  const bounds = { gte: new Date(now.getTime() - days * DAY_MS), lt: now };
  const products = await db.product.findMany({
    where: { status: { not: "ARCHIVED" }, productType: "GOODS", variants: { none: {} } },
    select: { id: true, name: true, sku: true, unit: true, costPrice: true, minStock: true, maxStock: true, inventory: { select: { quantity: true } }, branchStocks: { select: { branchId: true, quantity: true } } },
  });
  const sold = await netSold(db, bounds, branchId);
  const stock = await stockOf(db, branchId, products);
  const branchSql = branchId ? Prisma.sql`AND o."branchId" = ${branchId}` : Prisma.empty;
  const last = await db.$queryRaw<Array<{ productId: string; last: Date }>>`
    SELECT oi."productId", MAX(o."createdAt") AS last
    FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
    WHERE o."orderStatus" = 'COMPLETED' AND oi."productId" IS NOT NULL ${branchSql}
    GROUP BY oi."productId"`;
  const lastSold = new Map(last.map((row) => [row.productId, row.last]));
  return products.map((product): StockHealthRow => {
    const quantity = stock.get(product.id) || 0;
    const net = Math.max(0, sold.get(product.id) || 0);
    const perDay = net / days;
    const daysLeft = perDay > 0 ? Math.max(0, quantity) / perDay : null;
    return {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      stock: quantity,
      stockValue: Math.round(Math.max(0, quantity) * Number(product.costPrice)),
      sold: net,
      perDay,
      daysLeft,
      outDate: daysLeft === null ? null : new Date(now.getTime() + daysLeft * DAY_MS),
      minStock: product.minStock,
      maxStock: product.maxStock,
      lastSoldAt: lastSold.get(product.id) ?? null,
      status: stockStatus(quantity, product.minStock, product.maxStock, daysLeft, soonDays),
    };
  });
}
