import type { Prisma, RecordStatus } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { slugify, uniqueCategorySlug, uniqueSku, upsertProduct } from "@/server/services/catalog-service";
import { adjustStock } from "@/server/services/inventory-service";
import { isCode128Text } from "@/lib/barcode";

/* ------------------------------------------------------------------ */
/* Đơn vị tính                                                         */
/* ------------------------------------------------------------------ */

export type ProductUnitInput = { name: string; conversion: number; salePrice: number; sku: string | null };

export const MAX_UNITS = 10;

/** Replaces the product's extra units with the given list (KiotViet "Đơn vị tính" tab). */
export async function saveProductUnits(tx: Prisma.TransactionClient, productId: string, baseUnit: string, units: ProductUnitInput[], userId: string) {
  const product = await tx.product.findUnique({ where: { id: productId }, include: { units: true } });
  if (!product || product.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy hàng hóa.");
  if (units.length > MAX_UNITS) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_UNITS} đơn vị quy đổi.`);
  const base = baseUnit.trim() || "Cái";
  const seen = new Set([base.toLowerCase()]);
  for (const unit of units) {
    const key = unit.name.trim().toLowerCase();
    if (!key) throw new AdminFormError("VALIDATION_ERROR", "Tên đơn vị không được trống.");
    if (seen.has(key)) throw new AdminFormError("VALIDATION_ERROR", `Đơn vị "${unit.name}" bị trùng.`);
    seen.add(key);
    if (!Number.isInteger(unit.conversion) || unit.conversion < 2) throw new AdminFormError("VALIDATION_ERROR", `Giá trị quy đổi của "${unit.name}" phải là số nguyên từ 2.`);
    if (unit.sku) {
      const sku = unit.sku.trim().toUpperCase();
      const clash = await tx.product.findUnique({ where: { sku }, select: { id: true } });
      const unitClash = await tx.productUnit.findUnique({ where: { sku }, select: { productId: true } });
      if (clash || (unitClash && unitClash.productId !== productId)) throw new AdminFormError("VALIDATION_ERROR", `Mã ${sku} đã được dùng.`);
    }
  }

  await tx.product.update({ where: { id: productId }, data: { unit: base } });
  await tx.productUnit.deleteMany({ where: { productId } });
  for (const unit of units) {
    await tx.productUnit.create({ data: { productId, name: unit.name.trim(), conversion: unit.conversion, salePrice: Math.round(unit.salePrice), sku: unit.sku ? unit.sku.trim().toUpperCase() : null } });
  }
  const summary = units.map((unit) => `${unit.name}=${unit.conversion} ${base}`).join(", ") || "không có";
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Product", entityId: productId, description: `Cập nhật đơn vị tính ${product.name}: cơ bản ${base}; quy đổi ${summary}` } });
  return { unit: base, units: units.length };
}

/* ------------------------------------------------------------------ */
/* Biến thể (thuộc tính)                                               */
/* ------------------------------------------------------------------ */

export type VariantAttributeInput = { name: string; values: string[] };
export const MAX_VARIANTS = 50;

function combinations(attributes: VariantAttributeInput[]) {
  let result: Array<Record<string, string>> = [{}];
  for (const attribute of attributes) {
    const next: Array<Record<string, string>> = [];
    for (const combo of result) for (const value of attribute.values) next.push({ ...combo, [attribute.name]: value });
    result = next;
  }
  return result;
}

function attributeKey(attributes: unknown) {
  if (!attributes || typeof attributes !== "object") return "";
  return Object.entries(attributes as Record<string, string>).map(([k, v]) => `${k.toLowerCase()}=${String(v).toLowerCase()}`).sort().join("|");
}

/**
 * Generates variant products from attribute values (e.g. Màu: Đỏ, Xanh × Size: M, L).
 * Each variant is a normal product (own SKU, price, stock) linked by parentId.
 * Combinations that already exist are skipped, so the action can be re-run after adding a value.
 */
export async function createVariants(tx: Prisma.TransactionClient, parentId: string, attributes: VariantAttributeInput[], userId: string) {
  const parent = await tx.product.findUnique({ where: { id: parentId }, include: { variants: { select: { attributes: true } } } });
  if (!parent || parent.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy hàng hóa.");
  if (parent.parentId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đây là một biến thể. Hãy tạo biến thể từ hàng hóa gốc.");
  const cleaned = attributes
    .map((attribute) => ({ name: attribute.name.trim(), values: [...new Set(attribute.values.map((value) => value.trim()).filter(Boolean))] }))
    .filter((attribute) => attribute.name && attribute.values.length);
  if (!cleaned.length) throw new AdminFormError("VALIDATION_ERROR", "Nhập ít nhất một thuộc tính và giá trị.");
  if (new Set(cleaned.map((a) => a.name.toLowerCase())).size !== cleaned.length) throw new AdminFormError("VALIDATION_ERROR", "Tên thuộc tính bị trùng.");
  const combos = combinations(cleaned);
  const existing = new Set(parent.variants.map((variant) => attributeKey(variant.attributes)));
  const fresh = combos.filter((combo) => !existing.has(attributeKey(combo)));
  if (parent.variants.length + fresh.length > MAX_VARIANTS) throw new AdminFormError("VALIDATION_ERROR", `Một hàng hóa có tối đa ${MAX_VARIANTS} biến thể.`);

  const created: string[] = [];
  for (const combo of fresh) {
    const values = Object.values(combo);
    const skuSuffix = values.map((value) => slugify(value).replace(/-/g, "").toUpperCase().slice(0, 6) || "X").join("-");
    const sku = await uniqueSku(tx, `${parent.sku}-${skuSuffix}`);
    const variant = await upsertProduct(tx, "create", {
      name: `${parent.name} - ${values.join(" - ")}`,
      slug: null,
      sku,
      categoryId: parent.categoryId,
      shortDescription: parent.shortDescription,
      description: null,
      costPrice: Number(parent.costPrice),
      salePrice: Number(parent.salePrice),
      promotionPrice: parent.promotionPrice === null ? null : Number(parent.promotionPrice),
      thumbnail: parent.thumbnail,
      status: parent.status,
      minStock: parent.minStock,
      stockQuantity: 0,
      metaTitle: null,
      metaDescription: null,
      tags: parent.tags,
      unit: parent.unit,
      brandId: parent.brandId,
      location: parent.location,
      maxStock: parent.maxStock,
      weightGram: parent.weightGram,
    }, userId);
    await tx.product.update({ where: { id: variant.id }, data: { parentId: parent.id, attributes: combo } });
    created.push(variant.sku);
  }
  if (created.length) {
    await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Product", entityId: parent.id, description: `Tạo ${created.length} biến thể cho ${parent.name}: ${created.join(", ")}` } });
  }
  return { created: created.length, skipped: combos.length - fresh.length };
}

/* ------------------------------------------------------------------ */
/* Bảng giá                                                            */
/* ------------------------------------------------------------------ */

export type PriceBookInput = {
  id: string | null;
  name: string;
  customerGroupId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  status: RecordStatus;
  note: string | null;
  items: Array<{ productId: string; price: number }>;
};

export const MAX_PRICE_BOOK_ITEMS = 2000;

export async function savePriceBook(tx: Prisma.TransactionClient, input: PriceBookInput, userId: string) {
  if (input.startsAt && input.endsAt && input.startsAt > input.endsAt) throw new AdminFormError("VALIDATION_ERROR", "Ngày kết thúc phải sau ngày bắt đầu.");
  if (input.items.length > MAX_PRICE_BOOK_ITEMS) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_PRICE_BOOK_ITEMS} hàng trong một bảng giá.`);
  const ids = [...new Set(input.items.map((item) => item.productId))];
  if (ids.length !== input.items.length) throw new AdminFormError("VALIDATION_ERROR", "Có hàng hóa bị lặp trong bảng giá.");
  if (ids.length) {
    const found = await tx.product.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có hàng hóa không còn tồn tại.");
  }
  if (input.customerGroupId) {
    const group = await tx.customerGroup.findUnique({ where: { id: input.customerGroupId } });
    if (!group || group.status === "ARCHIVED") throw new AdminFormError("VALIDATION_ERROR", "Nhóm khách hàng không hợp lệ.");
  }
  const data = { name: input.name, customerGroupId: input.customerGroupId, startsAt: input.startsAt, endsAt: input.endsAt, status: input.status, note: input.note };
  let bookId: string;
  if (input.id) {
    const current = await tx.priceBook.findUnique({ where: { id: input.id } });
    if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng giá.");
    await tx.priceBook.update({ where: { id: input.id }, data });
    await tx.priceBookItem.deleteMany({ where: { priceBookId: input.id } });
    bookId = input.id;
  } else {
    bookId = (await tx.priceBook.create({ data })).id;
  }
  if (input.items.length) {
    await tx.priceBookItem.createMany({ data: input.items.map((item) => ({ priceBookId: bookId, productId: item.productId, price: Math.round(item.price) })) });
  }
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "PriceBook", entityId: bookId, description: `${input.id ? "Cập nhật" : "Tạo"} bảng giá ${input.name} (${input.items.length} hàng)` } });
  return { id: bookId };
}

export async function archivePriceBook(tx: Prisma.TransactionClient, id: string, userId: string) {
  const current = await tx.priceBook.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng giá.");
  await tx.priceBook.update({ where: { id }, data: { status: "ARCHIVED", name: `${current.name} (lưu trữ ${id.slice(-4)})` } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "PriceBook", entityId: id, description: `Lưu trữ bảng giá ${current.name}` } });
  return { id };
}

/** A price book can be used now: active, inside its date window. */
export function priceBookActiveWhere(now: Date): Prisma.PriceBookWhereInput {
  return {
    status: "ACTIVE",
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
  };
}

/** Loads a price book for a POS sale and checks it applies to this customer. */
export async function priceBookForSale(tx: Prisma.TransactionClient, priceBookId: string, customerGroupId: string | null, now = new Date()) {
  const book = await tx.priceBook.findFirst({ where: { id: priceBookId, ...priceBookActiveWhere(now) }, include: { items: true } });
  if (!book) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bảng giá không còn hiệu lực.");
  if (book.customerGroupId && book.customerGroupId !== customerGroupId) throw new AdminFormError("BUSINESS_RULE_ERROR", `Bảng giá ${book.name} chỉ áp dụng cho nhóm khách hàng riêng.`);
  return { id: book.id, name: book.name, prices: new Map(book.items.map((item) => [item.productId, Number(item.price)])) };
}

/* ------------------------------------------------------------------ */
/* Import hàng hóa từ Excel / CSV                                       */
/* ------------------------------------------------------------------ */

export const IMPORT_COLUMNS = ["Mã hàng", "Tên hàng", "Nhóm hàng", "Giá vốn", "Giá bán", "Tồn kho", "Đơn vị tính", "Tồn tối thiểu", "Trạng thái", "Mã vạch"] as const;
export const MAX_IMPORT_ROWS = 2000;

type ImportField = "sku" | "name" | "category" | "costPrice" | "salePrice" | "stock" | "unit" | "minStock" | "status" | "barcode";

const HEADER_ALIASES: Record<ImportField, string[]> = {
  sku: ["ma hang", "ma san pham", "sku", "ma"],
  name: ["ten hang", "ten san pham", "ten hang hoa", "ten"],
  category: ["nhom hang", "danh muc", "nhom"],
  costPrice: ["gia von"],
  salePrice: ["gia ban"],
  stock: ["ton kho", "ton", "so luong"],
  unit: ["don vi tinh", "dvt", "don vi"],
  minStock: ["ton toi thieu", "dinh muc ton it nhat", "ton it nhat"],
  status: ["trang thai", "dang kinh doanh"],
  barcode: ["ma vach", "barcode", "ma vach san pham"],
};

function normalizeHeader(value: string) {
  return slugify(value).replace(/-/g, " ").replace(/\s*\(.*$/, "").trim();
}

function parseNumber(value: string | undefined): number | null | "invalid" {
  const text = (value ?? "").trim();
  if (!text) return null;
  // "18.000" / "1,250,000" = thousand separators (VN style); "12000" or "12000.5" = plain number.
  if (/^-?\d{1,3}([.,\s]\d{3})+$/.test(text)) return Number(text.replace(/[.,\s]/g, ""));
  if (/^-?\d+(\.\d+)?$/.test(text)) return Math.round(Number(text));
  return "invalid";
}

function parseStatus(value: string | undefined): RecordStatus | null | "invalid" {
  const text = normalizeHeader(value ?? "");
  if (!text) return null;
  if (["dang ban", "dang kinh doanh", "active", "1", "co", "true"].includes(text)) return "ACTIVE";
  if (["ngung ban", "ngung kinh doanh", "an", "hidden", "0", "khong", "false"].includes(text)) return "HIDDEN";
  if (["nhap", "draft"].includes(text)) return "DRAFT";
  return "invalid";
}

export type ImportRowResult = {
  row: number;
  sku: string;
  name: string;
  action: "create" | "update" | "error";
  costPrice: number | null;
  salePrice: number | null;
  stock: number | null;
  category: string | null;
  message: string | null;
};

export type ImportResult = { total: number; creates: number; updates: number; errors: number; categoriesToCreate: string[]; rows: ImportRowResult[]; committed: boolean };

/**
 * Validates (and when commit=true, applies) a product sheet. Upsert by "Mã hàng".
 * Stock changes go through adjustStock so each one leaves an InventoryTransaction.
 * Nothing is written if any row has an error: the user fixes the file and imports again.
 */
export async function importProducts(tx: Prisma.TransactionClient, sheet: string[][], userId: string, commit: boolean, branchId: string | null = null): Promise<ImportResult> {
  if (sheet.length < 2) throw new AdminFormError("VALIDATION_ERROR", "File không có dòng dữ liệu nào.");
  const header = sheet[0].map(normalizeHeader);
  const columns = new Map<ImportField, number>();
  for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<[ImportField, string[]]>) {
    const index = header.findIndex((cell) => aliases.includes(cell));
    if (index >= 0) columns.set(field, index);
  }
  if (!columns.has("name") && !columns.has("sku")) throw new AdminFormError("VALIDATION_ERROR", "Không thấy cột \"Mã hàng\" hoặc \"Tên hàng\". Hãy dùng file mẫu.");
  const body = sheet.slice(1);
  if (body.length > MAX_IMPORT_ROWS) throw new AdminFormError("VALIDATION_ERROR", `Mỗi lần import tối đa ${MAX_IMPORT_ROWS} dòng.`);
  const cell = (row: string[], field: ImportField) => (columns.has(field) ? (row[columns.get(field)!] ?? "").trim() : undefined);

  const skus = body.map((row) => (cell(row, "sku") || "").toUpperCase().replace(/\s+/g, "-")).filter(Boolean);
  const existing = new Map((await tx.product.findMany({ where: { sku: { in: skus } }, include: { inventory: true } })).map((p) => [p.sku, p]));
  const categories = await tx.category.findMany({ where: { status: { not: "ARCHIVED" } }, select: { id: true, name: true } });
  const categoryByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const newCategories = new Set<string>();
  const seenSkus = new Set<string>();
  const seenBarcodes = new Set<string>();

  const rows: ImportRowResult[] = body.map((row, index) => {
    const rowNumber = index + 2;
    const sku = (cell(row, "sku") || "").toUpperCase().replace(/\s+/g, "-");
    const current = sku ? existing.get(sku) : undefined;
    const name = cell(row, "name") || current?.name || "";
    const costPrice = parseNumber(cell(row, "costPrice"));
    const salePrice = parseNumber(cell(row, "salePrice"));
    const stock = parseNumber(cell(row, "stock"));
    const minStock = parseNumber(cell(row, "minStock"));
    const status = parseStatus(cell(row, "status"));
    const category = cell(row, "category") || null;
    const result: ImportRowResult = { row: rowNumber, sku, name, action: current ? "update" : "create", costPrice: typeof costPrice === "number" ? costPrice : null, salePrice: typeof salePrice === "number" ? salePrice : null, stock: typeof stock === "number" ? stock : null, category, message: null };
    const fail = (message: string) => ({ ...result, action: "error" as const, message });
    if (!name) return fail("Thiếu tên hàng.");
    if (name.length > 200) return fail("Tên hàng quá dài.");
    if (sku && sku.length > 60) return fail("Mã hàng quá dài.");
    if (sku && seenSkus.has(sku)) return fail("Mã hàng bị lặp trong file.");
    if (sku) seenSkus.add(sku);
    if (current?.status === "ARCHIVED") return fail("Mã hàng thuộc hàng đã lưu trữ.");
    for (const [label, value] of [["Giá vốn", costPrice], ["Giá bán", salePrice], ["Tồn kho", stock], ["Tồn tối thiểu", minStock]] as const) {
      if (value === "invalid" || (typeof value === "number" && (value < 0 || !Number.isFinite(value) || value > 1e12))) return fail(`${label} không hợp lệ.`);
    }
    if (status === "invalid") return fail("Trạng thái không hợp lệ (dùng: Đang bán / Ngừng bán / Nháp).");
    const barcode = cell(row, "barcode");
    if (barcode) {
      if (!isCode128Text(barcode)) return fail("Mã vạch chỉ gồm chữ không dấu, số, ký hiệu (tối đa 48 ký tự).");
      if (seenBarcodes.has(barcode)) return fail("Mã vạch bị lặp trong file.");
      seenBarcodes.add(barcode);
    }
    if (current && typeof stock === "number" && stock < (current.inventory?.reservedQuantity || 0)) return fail(`Tồn kho nhỏ hơn số đang giữ cho đơn (${current.inventory?.reservedQuantity}).`);
    if (category && !categoryByName.has(category.toLowerCase())) newCategories.add(category);
    return result;
  });

  const summary: ImportResult = {
    total: rows.length,
    creates: rows.filter((r) => r.action === "create").length,
    updates: rows.filter((r) => r.action === "update").length,
    errors: rows.filter((r) => r.action === "error").length,
    categoriesToCreate: [...newCategories],
    rows,
    committed: false,
  };
  if (!commit) return summary;
  if (summary.errors) throw new AdminFormError("VALIDATION_ERROR", `File còn ${summary.errors} dòng lỗi. Sửa rồi import lại.`);

  for (const name of newCategories) {
    const created = await tx.category.create({ data: { name, slug: await uniqueCategorySlug(tx, name, null), status: "ACTIVE" } });
    categoryByName.set(name.toLowerCase(), created.id);
    await tx.activityLog.create({ data: { userId, action: "IMPORT", entityType: "Category", entityId: created.id, description: `Tạo nhóm hàng ${name} khi import` } });
  }

  for (const [index, result] of rows.entries()) {
    const raw = body[index];
    const current = result.sku ? existing.get(result.sku) : undefined;
    const minStock = parseNumber(cell(raw, "minStock"));
    const status = parseStatus(cell(raw, "status"));
    const unit = cell(raw, "unit") || null;
    const categoryId = result.category ? categoryByName.get(result.category.toLowerCase()) ?? null : current?.categoryId ?? null;
    const product = await upsertProduct(tx, current ? "update" : "create", {
      name: result.name,
      slug: current?.slug ?? null,
      sku: result.sku || null,
      categoryId,
      shortDescription: current?.shortDescription ?? null,
      description: current?.description ?? null,
      costPrice: result.costPrice ?? Number(current?.costPrice ?? 0),
      salePrice: result.salePrice ?? Number(current?.salePrice ?? 0),
      promotionPrice: current?.promotionPrice == null ? null : Number(current.promotionPrice),
      thumbnail: current?.thumbnail ?? null,
      status: (status as RecordStatus | null) ?? current?.status ?? "ACTIVE",
      minStock: typeof minStock === "number" ? minStock : current?.minStock ?? 0,
      stockQuantity: current ? 0 : result.stock ?? 0,
      metaTitle: current?.metaTitle ?? null,
      metaDescription: current?.metaDescription ?? null,
      tags: current?.tags ?? null,
      unit,
      branchId,
      ...(cell(raw, "barcode") ? { barcode: cell(raw, "barcode") } : {}),
    }, userId, current?.id);
    if (current && result.stock !== null) {
      if (!current.inventory) await tx.inventory.create({ data: { productId: current.id, quantity: 0, reservedQuantity: 0 } });
      await adjustStock(tx, product.id, result.stock, "Import Excel", branchId);
    }
    result.sku = product.sku;
  }
  await tx.activityLog.create({ data: { userId, action: "IMPORT", entityType: "Product", entityId: null, description: `Import hàng hóa: ${summary.creates} thêm mới, ${summary.updates} cập nhật` } });
  return { ...summary, committed: true };
}
