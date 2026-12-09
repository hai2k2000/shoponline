import type { Prisma, StockDocType } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { adjustStock, defaultBranchId, exportAvailableStock, importStock } from "@/server/services/inventory-service";
import { assertPeriodOpen } from "@/server/services/period-lock";
import { isStocked } from "@/server/services/recipe-service";

/**
 * Phiếu kho kiểu KiotViet:
 * - Kiểm kho (STOCKTAKE): đếm tồn thực tế, "Hoàn thành" cân bằng kho về số thực tế.
 * - Xuất hủy (WRITE_OFF): hàng hỏng/hết hạn, trừ kho theo giá vốn.
 * - Trả hàng nhập (SUPPLIER_RETURN): trả lại nhà cung cấp, trừ kho, ghi tiền NCC hoàn lại.
 * - Xuất dùng nội bộ (INTERNAL_USE): hàng dùng cho cửa hàng (pha chế thử, quà tặng...), trừ kho theo giá vốn.
 * Phiếu tạm (DRAFT) chưa đụng tới kho; mọi thay đổi tồn đều qua inventory-service nên luôn có InventoryTransaction và không bao giờ âm.
 */

export const STOCK_DOC_META: Record<StockDocType, { prefix: string; label: string; entityType: string; path: string }> = {
  STOCKTAKE: { prefix: "KK", label: "phiếu kiểm kho", entityType: "Stocktake", path: "/admin/stocktakes" },
  WRITE_OFF: { prefix: "XH", label: "phiếu xuất hủy", entityType: "WriteOff", path: "/admin/write-offs" },
  SUPPLIER_RETURN: { prefix: "THN", label: "phiếu trả hàng nhập", entityType: "SupplierReturn", path: "/admin/supplier-returns" },
  INTERNAL_USE: { prefix: "XDNB", label: "phiếu xuất dùng nội bộ", entityType: "InternalUse", path: "/admin/internal-uses" },
  PRODUCTION: { prefix: "PSX", label: "phiếu sản xuất", entityType: "Production", path: "/admin/productions" },
};

const EXPORT_NOTES: Record<StockDocType, string> = { STOCKTAKE: "Cân bằng kho", WRITE_OFF: "Xuất hủy", SUPPLIER_RETURN: "Trả hàng nhập", INTERNAL_USE: "Xuất dùng nội bộ", PRODUCTION: "Sản xuất" };

export type StockDocItemInput = { productId: string; quantity?: number | null; actualQuantity?: number | null; unitCost?: number | null };

export type StockDocResult = { id: string; code: string; status: "DRAFT" | "COMPLETED" | "CANCELLED" };

export type StockDocInput = {
  id?: string | null;
  type: StockDocType;
  supplierId?: string | null;
  purchaseOrderId?: string | null;
  reason?: string | null;
  note?: string | null;
  refundAmount?: number | null;
  items: StockDocItemInput[];
  complete: boolean;
};

function stockDocCode(type: StockDocType) {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${STOCK_DOC_META[type].prefix}${now.toISOString().slice(2, 10).replaceAll("-", "")}${rand}`;
}

async function lockStockDoc(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "StockDocument" WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu.");
  const doc = await tx.stockDocument.findUnique({ where: { id }, include: { items: true } });
  if (!doc) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu.");
  return doc;
}

function mergeItems(type: StockDocType, items: StockDocItemInput[]) {
  const merged = new Map<string, StockDocItemInput>();
  for (const item of items) {
    const existing = merged.get(item.productId);
    if (type === "STOCKTAKE") {
      if (item.actualQuantity == null || item.actualQuantity < 0) throw new AdminFormError("VALIDATION_ERROR", "Tồn thực tế phải từ 0 trở lên.");
      merged.set(item.productId, { ...item, actualQuantity: (existing?.actualQuantity || 0) + item.actualQuantity });
    } else {
      if (!item.quantity || item.quantity < 1) throw new AdminFormError("VALIDATION_ERROR", "Số lượng phải lớn hơn 0.");
      merged.set(item.productId, { ...item, quantity: (existing?.quantity || 0) + item.quantity });
    }
  }
  return [...merged.values()];
}

/** Tạo hoặc sửa phiếu tạm; complete=true thì hoàn thành luôn trong cùng transaction. */
export async function saveStockDocument(tx: Prisma.TransactionClient, input: StockDocInput, userId: string, currentBranchId: string | null = null): Promise<StockDocResult> {
  const meta = STOCK_DOC_META[input.type];
  if (input.type === "PRODUCTION") throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu sản xuất lập ở màn Sản xuất.");
  // An existing draft keeps its branch; a new one belongs to the user's current branch.
  const existingBranch = input.id ? (await tx.stockDocument.findUnique({ where: { id: input.id }, select: { branchId: true } }))?.branchId : null;
  const branchId = existingBranch || currentBranchId || (await defaultBranchId(tx));
  if (!input.items.length) throw new AdminFormError("VALIDATION_ERROR", "Phiếu cần ít nhất một hàng hóa.");
  const items = mergeItems(input.type, input.items);

  let supplierId: string | null = null;
  let purchaseOrderId: string | null = null;
  if (input.type === "SUPPLIER_RETURN") {
    if (!input.supplierId) throw new AdminFormError("VALIDATION_ERROR", "Chọn nhà cung cấp nhận hàng trả.");
    const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId }, select: { id: true, status: true } });
    if (!supplier || supplier.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Nhà cung cấp không hợp lệ.");
    supplierId = supplier.id;
    if (input.purchaseOrderId) {
      const purchase = await tx.purchaseOrder.findUnique({ where: { id: input.purchaseOrderId }, select: { id: true, supplierId: true, status: true } });
      if (!purchase || purchase.status !== "RECEIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ trả hàng cho đơn nhập đã nhận.");
      if (purchase.supplierId && purchase.supplierId !== supplierId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đơn nhập không thuộc nhà cung cấp đã chọn.");
      purchaseOrderId = purchase.id;
    }
  }

  const products = await tx.product.findMany({
    where: { id: { in: items.map((item) => item.productId) } },
    select: { id: true, name: true, sku: true, status: true, productType: true, costPrice: true, branchStocks: { where: { branchId }, select: { quantity: true } } },
  });
  const productMap = new Map(products.map((product) => [product.id, product]));

  const rows = items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product || product.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Có hàng hóa không hợp lệ hoặc đã ngừng kinh doanh.");
    if (!isStocked(product.productType)) throw new AdminFormError("BUSINESS_RULE_ERROR", `${product.name} không có tồn kho riêng (món chế biến hoặc dịch vụ).`);
    const systemQuantity = product.branchStocks[0]?.quantity || 0;
    const unitCost = input.type === "SUPPLIER_RETURN" && item.unitCost != null ? item.unitCost : Number(product.costPrice);
    const quantity = input.type === "STOCKTAKE" ? (item.actualQuantity || 0) - systemQuantity : item.quantity || 0;
    return {
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      systemQuantity,
      actualQuantity: input.type === "STOCKTAKE" ? item.actualQuantity ?? 0 : null,
      quantity,
      unitCost,
      total: unitCost * quantity,
    };
  });

  const totals = sumRows(rows);
  const refundAmount = input.type === "SUPPLIER_RETURN" ? Math.max(0, input.refundAmount ?? totals.totalValue) : 0;
  const data = {
    supplierId,
    purchaseOrderId,
    reason: input.reason || null,
    note: input.note || null,
    totalQuantity: totals.totalQuantity,
    totalValue: totals.totalValue,
    refundAmount,
  };

  let docId: string;
  let code: string;
  if (input.id) {
    const doc = await lockStockDoc(tx, input.id);
    if (doc.type !== input.type) throw new AdminFormError("BUSINESS_RULE_ERROR", "Loại phiếu không khớp.");
    if (doc.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", `Chỉ sửa được ${meta.label} ở trạng thái phiếu tạm.`);
    await tx.stockDocumentItem.deleteMany({ where: { documentId: doc.id } });
    await tx.stockDocument.update({ where: { id: doc.id }, data: { ...data, items: { create: rows } } });
    docId = doc.id;
    code = doc.code;
    await tx.activityLog.create({ data: { userId, action: "UPDATE_STOCK_DOC", entityType: meta.entityType, entityId: doc.id, description: `Cập nhật ${meta.label} ${doc.code}` } });
  } else {
    const doc = await tx.stockDocument.create({ data: { ...data, branchId, code: stockDocCode(input.type), type: input.type, createdById: userId, items: { create: rows } } });
    docId = doc.id;
    code = doc.code;
    await tx.activityLog.create({ data: { userId, action: "CREATE_STOCK_DOC", entityType: meta.entityType, entityId: doc.id, description: `Tạo ${meta.label} ${doc.code}` } });
  }

  if (input.complete) return completeStockDocument(tx, docId, userId);
  return { id: docId, code, status: "DRAFT" };
}

function sumRows(rows: Array<{ quantity: number; total: number }>) {
  return rows.reduce((sum, row) => ({ totalQuantity: sum.totalQuantity + row.quantity, totalValue: sum.totalValue + row.total }), { totalQuantity: 0, totalValue: 0 });
}

/** Hoàn thành phiếu: áp dụng vào kho với tồn hiện tại (khóa dòng tồn kho). */
export async function completeStockDocument(tx: Prisma.TransactionClient, id: string, userId: string): Promise<StockDocResult> {
  const doc = await lockStockDoc(tx, id);
  const meta = STOCK_DOC_META[doc.type];
  if (doc.type === "PRODUCTION") throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu sản xuất xử lý ở màn Sản xuất.");
  if (doc.status !== "DRAFT") throw new AdminFormError("BUSINESS_RULE_ERROR", `${capitalize(meta.label)} ${doc.code} đã ${doc.status === "COMPLETED" ? "hoàn thành" : "bị hủy"}.`);

  const updated: Array<{ quantity: number; total: number }> = [];
  for (const item of doc.items) {
    const unitCost = Number(item.unitCost);
    if (doc.type === "STOCKTAKE") {
      const actual = item.actualQuantity ?? 0;
      const result = await adjustStock(tx, item.productId, actual, `Cân bằng kho ${doc.code}`, doc.branchId);
      const diff = actual - result.beforeQuantity;
      await tx.stockDocumentItem.update({ where: { id: item.id }, data: { systemQuantity: result.beforeQuantity, quantity: diff, total: diff * unitCost } });
      updated.push({ quantity: diff, total: diff * unitCost });
    } else {
      const note = `${EXPORT_NOTES[doc.type]} ${doc.code}`;
      const result = await exportAvailableStock(tx, { productId: item.productId, quantity: item.quantity, type: "EXPORT", note, branchId: doc.branchId });
      await tx.stockDocumentItem.update({ where: { id: item.id }, data: { systemQuantity: result.beforeQuantity } });
      updated.push({ quantity: item.quantity, total: Number(item.total) });
    }
  }

  const totals = sumRows(updated);
  await tx.stockDocument.update({
    where: { id },
    data: { status: "COMPLETED", completedAt: new Date(), totalQuantity: totals.totalQuantity, totalValue: totals.totalValue },
  });
  await tx.activityLog.create({ data: { userId, action: "COMPLETE_STOCK_DOC", entityType: meta.entityType, entityId: id, description: `Hoàn thành ${meta.label} ${doc.code}` } });
  return { id, code: doc.code, status: "COMPLETED" };
}

/**
 * Hủy phiếu. Phiếu tạm hủy ngay. Phiếu xuất hủy / trả hàng nhập đã hoàn thành thì nhập lại kho.
 * Phiếu kiểm kho đã cân bằng không hủy được (như KiotViet): tạo phiếu kiểm mới để điều chỉnh.
 */
export async function cancelStockDocument(tx: Prisma.TransactionClient, id: string, userId: string): Promise<StockDocResult> {
  const doc = await lockStockDoc(tx, id);
  const meta = STOCK_DOC_META[doc.type];
  if (doc.type === "PRODUCTION") throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu sản xuất hủy ở màn Sản xuất.");
  if (doc.status === "CANCELLED") return { id, code: doc.code, status: "CANCELLED" };
  if (doc.status === "COMPLETED") {
    if (doc.type === "STOCKTAKE") throw new AdminFormError("BUSINESS_RULE_ERROR", "Phiếu kiểm kho đã cân bằng không thể hủy. Hãy tạo phiếu kiểm mới để điều chỉnh.");
    await assertPeriodOpen(tx, doc.completedAt || doc.createdAt, meta.label);
    for (const item of doc.items) {
      await importStock(tx, { productId: item.productId, quantity: item.quantity, type: "ADJUST", note: `Hủy ${meta.label} ${doc.code}`, branchId: doc.branchId });
    }
  }
  await tx.stockDocument.update({ where: { id }, data: { status: "CANCELLED" } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL_STOCK_DOC", entityType: meta.entityType, entityId: id, description: `Hủy ${meta.label} ${doc.code}` } });
  return { id, code: doc.code, status: "CANCELLED" };
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
