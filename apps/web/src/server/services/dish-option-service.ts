import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/* ------------------------------------------------------------------ */
/* Ghi chú món (Tùy chọn): ít đá, nhiều đường, topping có giá thêm       */
/* ------------------------------------------------------------------ */

type Db = Prisma.TransactionClient;
const MAX_OPTIONS = 30;
const MAX_PICKED = 10;
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value));

export type DishOptionGroupView = { id: string; name: string; multiple: boolean; options: Array<{ id: string; name: string; price: number }> };

const activeGroupSelect = {
  id: true,
  name: true,
  multiple: true,
  allProducts: true,
  categories: { select: { id: true } },
  products: { select: { id: true } },
  options: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }], select: { id: true, name: true, price: true } },
};

/** Nhóm tùy chọn áp dụng cho từng món (theo "mọi món", danh mục hoặc món được chọn). */
export async function optionGroupsByProduct(db: Db, products: Array<{ id: string; categoryId: string | null }>) {
  const groups = await db.dishOptionGroup.findMany({ where: { status: "ACTIVE" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: activeGroupSelect });
  const result = new Map<string, DishOptionGroupView[]>();
  for (const product of products) {
    const applied = groups.filter((group) => group.options.length && (group.allProducts || group.products.some((row) => row.id === product.id) || (product.categoryId && group.categories.some((row) => row.id === product.categoryId))));
    if (applied.length) result.set(product.id, applied.map((group) => ({ id: group.id, name: group.name, multiple: group.multiple, options: group.options.map((option) => ({ id: option.id, name: option.name, price: Number(option.price) })) })));
  }
  return result;
}

/**
 * Kiểm tra tùy chọn khách chọn cho một món và trả về giá cộng thêm và nhãn (giữ thứ tự nhóm).
 * Giá luôn lấy từ DB, không tin giá từ trình duyệt.
 */
export async function resolveDishOptions(db: Db, product: { id: string; name: string; categoryId: string | null }, optionIds: string[] | null | undefined) {
  const ids = [...new Set(optionIds || [])];
  if (!ids.length) return { extra: 0, label: null as string | null };
  if (ids.length > MAX_PICKED) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_PICKED} tùy chọn mỗi món.`);
  const groups = (await optionGroupsByProduct(db, [product])).get(product.id) || [];
  let extra = 0;
  const names: string[] = [];
  const found = new Set<string>();
  for (const group of groups) {
    const picked = group.options.filter((option) => ids.includes(option.id));
    if (!group.multiple && picked.length > 1) throw new AdminFormError("VALIDATION_ERROR", `Nhóm ${group.name} chỉ chọn một.`);
    for (const option of picked) {
      found.add(option.id);
      extra += option.price;
      names.push(option.price ? `${option.name} +${money(option.price)}` : option.name);
    }
  }
  if (found.size !== ids.length) throw new AdminFormError("BUSINESS_RULE_ERROR", `Có tùy chọn không áp dụng cho ${product.name}.`);
  return { extra, label: names.join(", ") };
}

export type DishOptionGroupInput = {
  id: string | null;
  name: string;
  multiple: boolean;
  allProducts: boolean;
  categoryIds: string[];
  productIds: string[];
  options: Array<{ name: string; price: number }>;
};

export async function saveDishOptionGroup(tx: Db, input: DishOptionGroupInput, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên nhóm.");
  const options = input.options.map((option) => ({ name: option.name.trim(), price: Math.round(option.price) })).filter((option) => option.name);
  if (!options.length) throw new AdminFormError("VALIDATION_ERROR", "Nhóm cần ít nhất một lựa chọn.");
  if (options.length > MAX_OPTIONS) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_OPTIONS} lựa chọn mỗi nhóm.`);
  if (new Set(options.map((option) => option.name.toLowerCase())).size !== options.length) throw new AdminFormError("VALIDATION_ERROR", "Tên lựa chọn bị trùng.");
  if (options.some((option) => option.price < 0 || option.price > 100_000_000)) throw new AdminFormError("VALIDATION_ERROR", "Giá thêm không hợp lệ.");
  if (!input.allProducts && !input.categoryIds.length && !input.productIds.length) throw new AdminFormError("VALIDATION_ERROR", "Chọn món hoặc danh mục áp dụng.");
  const categoryIds = input.allProducts ? [] : [...new Set(input.categoryIds)];
  const productIds = input.allProducts ? [] : [...new Set(input.productIds)];
  if (categoryIds.length && (await tx.category.count({ where: { id: { in: categoryIds } } })) !== categoryIds.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có danh mục không còn tồn tại.");
  if (productIds.length && (await tx.product.count({ where: { id: { in: productIds } } })) !== productIds.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có món không còn tồn tại.");

  const data = {
    name,
    multiple: input.multiple,
    allProducts: input.allProducts,
    categories: { set: categoryIds.map((id) => ({ id })) },
    products: { set: productIds.map((id) => ({ id })) },
  };
  let id: string;
  if (input.id) {
    const existing = await tx.dishOptionGroup.findUnique({ where: { id: input.id }, select: { id: true, status: true } });
    if (!existing || existing.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy nhóm ghi chú.");
    await tx.dishOptionGroup.update({ where: { id: input.id }, data });
    // Options are snapshotted on order lines as text, so replacing them is safe.
    await tx.dishOption.deleteMany({ where: { groupId: input.id } });
    id = input.id;
  } else {
    id = (await tx.dishOptionGroup.create({ data: { ...data, categories: { connect: categoryIds.map((row) => ({ id: row })) }, products: { connect: productIds.map((row) => ({ id: row })) } } })).id;
  }
  await tx.dishOption.createMany({ data: options.map((option, index) => ({ groupId: id, name: option.name, price: option.price, sortOrder: index })) });
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "DishOptionGroup", entityId: id, description: `${input.id ? "Cập nhật" : "Tạo"} nhóm ghi chú món ${name}: ${options.map((option) => option.name).join(", ")}`.slice(0, 1000) } });
  return { id };
}

export async function setDishOptionGroupStatus(tx: Db, id: string, status: "ACTIVE" | "HIDDEN" | "ARCHIVED", userId: string) {
  const group = await tx.dishOptionGroup.findUnique({ where: { id }, select: { name: true } });
  if (!group) throw new AdminFormError("NOT_FOUND", "Không tìm thấy nhóm ghi chú.");
  await tx.dishOptionGroup.update({ where: { id }, data: { status } });
  const label = status === "ACTIVE" ? "Áp dụng" : status === "HIDDEN" ? "Ngừng áp dụng" : "Xóa";
  await tx.activityLog.create({ data: { userId, action: status === "ARCHIVED" ? "DELETE" : "UPDATE", entityType: "DishOptionGroup", entityId: id, description: `${label} nhóm ghi chú món ${group.name}` } });
  return { id };
}
