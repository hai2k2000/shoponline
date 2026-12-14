import { diffChanges } from "@/lib/activity-log";
import type { Prisma, RecordStatus } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { defaultBranchId } from "@/server/services/inventory-service";
import { isCode128Text } from "@/lib/barcode";

export function slugify(value: string) {
  return value.replace(/đ/g, "d").replace(/Đ/g, "D").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");
}

export async function uniqueCategorySlug(tx: Prisma.TransactionClient, name: string, preferredSlug: string | null, ignoreId?: string) {
  const base = slugify(preferredSlug || name) || `danh-muc-${Date.now()}`;
  let candidate = base;
  let index = 2;
  while (true) {
    const existing = await tx.category.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = `${base}-${index++}`;
  }
}

async function uniqueProductSlug(tx: Prisma.TransactionClient, name: string, preferredSlug: string | null, ignoreId?: string) {
  const base = slugify(preferredSlug || name) || `san-pham-${Date.now()}`;
  let candidate = base;
  let index = 2;
  while (true) {
    const existing = await tx.product.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = `${base}-${index++}`;
  }
}

export async function uniqueSku(tx: Prisma.TransactionClient, preferredSku: string | null, ignoreId?: string) {
  const base = (preferredSku || `SKU-${Date.now()}`).trim().toUpperCase().replace(/\s+/g, "-");
  let candidate = base;
  let index = 2;
  while (true) {
    const existing = await tx.product.findUnique({ where: { sku: candidate }, select: { id: true } });
    if (!existing || existing.id === ignoreId) return candidate;
    candidate = `${base}-${index++}`;
  }
}

export type CategoryInput = {
  name: string;
  slug: string | null;
  parentId: string | null;
  description: string | null;
  sortOrder: number;
  status: RecordStatus;
};

export async function upsertCategory(tx: Prisma.TransactionClient, mode: "create" | "update", input: CategoryInput, userId: string, id?: string | null) {
  if (mode === "update" && !id) throw new AdminFormError("VALIDATION_ERROR", "Thiếu danh mục cần cập nhật.");
  const slug = await uniqueCategorySlug(tx, input.name, input.slug, id || undefined);
  const data = { name: input.name, slug, parentId: input.parentId === id ? null : input.parentId, description: input.description, sortOrder: input.sortOrder, status: input.status };
  const category = mode === "create" ? await tx.category.create({ data }) : await tx.category.update({ where: { id: id! }, data });
  await tx.activityLog.create({ data: { userId, action: mode === "create" ? "CREATE" : "UPDATE", entityType: "Category", entityId: category.id, description: `${mode === "create" ? "Tạo" : "Cập nhật"} danh mục ${category.name}` } });
  return category;
}

export async function archiveCategory(tx: Prisma.TransactionClient, id: string, userId: string) {
  const current = await tx.category.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy danh mục.");
  const category = await tx.category.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "Category", entityId: category.id, description: `Lưu trữ danh mục ${category.name}` } });
  return category;
}

export type ProductInput = {
  name: string;
  slug: string | null;
  sku: string | null;
  categoryId: string | null;
  shortDescription: string | null;
  description: string | null;
  costPrice: number;
  salePrice: number;
  promotionPrice: number | null;
  thumbnail: string | null;
  status: RecordStatus;
  minStock: number;
  stockQuantity: number;
  metaTitle: string | null;
  metaDescription: string | null;
  tags: string | null;
  /** Đơn vị tính cơ bản. Bỏ trống = giữ nguyên (mặc định "Cái"). */
  unit?: string | null;
  /** Chi nhánh nhận tồn kho ban đầu (mặc định: chi nhánh mặc định). */
  branchId?: string | null;
  /** Thời trang: thương hiệu, vị trí kệ, định mức tồn cao nhất, trọng lượng (gram). undefined = giữ nguyên. */
  brandId?: string | null;
  location?: string | null;
  maxStock?: number | null;
  weightGram?: number | null;
  trackExpiry?: boolean;
  soldByWeight?: boolean;
  scaleCode?: string | null;
  /** Mã vạch in trên tem (ASCII). undefined = giữ nguyên, null/"" = bỏ (in theo mã hàng). */
  barcode?: string | null;
};

const productChangeFields: Record<string, string> = {
  name: "Tên hàng",
  sku: "Mã hàng",
  categoryId: "Danh mục",
  brandId: "Thương hiệu",
  location: "Vị trí",
  barcode: "Mã vạch",
  maxStock: "Tồn tối đa",
  costPrice: "Giá vốn",
  salePrice: "Giá bán",
  promotionPrice: "Giá khuyến mãi",
  status: "Trạng thái",
  minStock: "Tồn tối thiểu",
  thumbnail: "Ảnh đại diện",
  unit: "Đơn vị tính",
  shortDescription: "Mô tả ngắn",
};

export async function upsertProduct(tx: Prisma.TransactionClient, mode: "create" | "update", input: ProductInput, userId: string, id?: string | null) {
  if (mode === "update" && !id) throw new AdminFormError("VALIDATION_ERROR", "Thiếu sản phẩm cần cập nhật.");
  if (input.maxStock != null && input.maxStock < input.minStock) throw new AdminFormError("VALIDATION_ERROR", "Định mức tồn cao nhất phải lớn hơn hoặc bằng tồn tối thiểu.");
  if (input.brandId) {
    const brand = await tx.brand.findUnique({ where: { id: input.brandId }, select: { status: true } });
    if (!brand || brand.status === "ARCHIVED") throw new AdminFormError("VALIDATION_ERROR", "Thương hiệu không hợp lệ.");
  }
  const barcode = input.barcode === undefined ? undefined : input.barcode?.trim() || null;
  if (barcode) {
    if (!isCode128Text(barcode)) throw new AdminFormError("VALIDATION_ERROR", "Mã vạch chỉ gồm chữ không dấu, số và ký hiệu, tối đa 48 ký tự.");
    const taken = await tx.product.findFirst({ where: { barcode, ...(id ? { id: { not: id } } : {}) }, select: { name: true } });
    if (taken) throw new AdminFormError("VALIDATION_ERROR", `Mã vạch ${barcode} đã dùng cho hàng ${taken.name}.`);
  }
  const scaleCode = input.scaleCode === undefined ? undefined : input.scaleCode?.trim() || null;
  if (scaleCode) {
    if (!/^\d{5}$/.test(scaleCode)) throw new AdminFormError("VALIDATION_ERROR", "Mã PLU cân gồm đúng 5 chữ số.");
    const taken = await tx.product.findFirst({ where: { scaleCode, ...(id ? { id: { not: id } } : {}) }, select: { name: true } });
    if (taken) throw new AdminFormError("VALIDATION_ERROR", `Mã PLU ${scaleCode} đã dùng cho hàng ${taken.name}.`);
  }
  const sku = await uniqueSku(tx, input.sku, id || undefined);
  const slug = await uniqueProductSlug(tx, input.name, input.slug, id || undefined);
  const data = {
    name: input.name,
    slug,
    sku,
    categoryId: input.categoryId,
    shortDescription: input.shortDescription,
    description: input.description,
    costPrice: input.costPrice,
    salePrice: input.salePrice,
    promotionPrice: input.promotionPrice,
    thumbnail: input.thumbnail,
    status: input.status,
    minStock: input.minStock,
    metaTitle: input.metaTitle,
    metaDescription: input.metaDescription,
    tags: input.tags,
    ...(input.unit ? { unit: input.unit } : {}),
    ...(input.brandId !== undefined ? { brandId: input.brandId } : {}),
    ...(input.location !== undefined ? { location: input.location?.trim().slice(0, 60) || null } : {}),
    ...(input.maxStock !== undefined ? { maxStock: input.maxStock } : {}),
    ...(input.weightGram !== undefined ? { weightGram: input.weightGram } : {}),
    ...(input.trackExpiry !== undefined ? { trackExpiry: input.trackExpiry } : {}),
    ...(input.soldByWeight !== undefined ? { soldByWeight: input.soldByWeight } : {}),
    ...(input.soldByWeight ? { unit: "g" } : {}),
    ...(scaleCode !== undefined ? { scaleCode } : {}),
    ...(barcode !== undefined ? { barcode } : {}),
  };
  const before = mode === "update" ? await tx.product.findUnique({ where: { id: id! } }) : null;
  const stockBranchId = mode === "create" && input.stockQuantity > 0 ? input.branchId || (await defaultBranchId(tx)) : null;
  const product = mode === "create"
    ? await tx.product.create({
        data: {
          ...data,
          inventory: { create: { quantity: input.stockQuantity, reservedQuantity: 0 } },
          branchStocks: stockBranchId ? { create: { branchId: stockBranchId, quantity: input.stockQuantity } } : undefined,
          transactions: input.stockQuantity > 0 ? { create: { branchId: stockBranchId, type: "IMPORT", quantity: input.stockQuantity, beforeQuantity: 0, afterQuantity: input.stockQuantity, note: "Tồn kho khởi tạo khi tạo sản phẩm" } } : undefined,
        },
      })
    : await tx.product.update({ where: { id: id! }, data });
  const changes = diffChanges(before, product, productChangeFields);
  await tx.activityLog.create({ data: { userId, action: mode === "create" ? "CREATE" : "UPDATE", entityType: "Product", entityId: product.id, description: `${mode === "create" ? "Tạo" : "Cập nhật"} sản phẩm ${product.name}`, changes: changes.length ? changes : undefined } });
  return product;
}

export async function archiveProduct(tx: Prisma.TransactionClient, id: string, userId: string) {
  const current = await tx.product.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy sản phẩm.");
  const product = await tx.product.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "Product", entityId: product.id, description: `Lưu trữ sản phẩm ${product.name}` } });
  return product;
}
