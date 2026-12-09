import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/** Thời trang: thương hiệu và thuộc tính chuẩn (Màu, Size, Chất liệu) dùng chung khi tạo biến thể. */

export const DEFAULT_ATTRIBUTES: Array<{ name: string; values: string[] }> = [
  { name: "Màu", values: ["Đen", "Trắng", "Be", "Xám", "Xanh navy", "Đỏ"] },
  { name: "Size", values: ["XS", "S", "M", "L", "XL", "XXL"] },
  { name: "Chất liệu", values: ["Cotton", "Linen", "Kaki", "Jean", "Lụa"] },
];

function cleanValues(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const value = raw.trim().slice(0, 40);
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

export async function saveBrand(tx: Prisma.TransactionClient, input: { id: string | null; name: string }, userId: string) {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên thương hiệu.");
  const duplicate = await tx.brand.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("BUSINESS_RULE_ERROR", `Thương hiệu "${name}" đã có.`);
  const brand = input.id ? await tx.brand.update({ where: { id: input.id }, data: { name } }) : await tx.brand.create({ data: { name } });
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "Brand", entityId: brand.id, description: `${input.id ? "Sửa" : "Thêm"} thương hiệu ${name}` } });
  return { id: brand.id };
}

export async function setBrandStatus(tx: Prisma.TransactionClient, id: string, active: boolean, userId: string) {
  const brand = await tx.brand.update({ where: { id }, data: { status: active ? "ACTIVE" : "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: active ? "UPDATE" : "ARCHIVE", entityType: "Brand", entityId: id, description: `${active ? "Mở lại" : "Ngừng dùng"} thương hiệu ${brand.name}` } });
  return { id };
}

export async function saveAttribute(tx: Prisma.TransactionClient, input: { id: string | null; name: string; values: string[]; sortOrder: number }, userId: string) {
  const name = input.name.trim().slice(0, 30);
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên thuộc tính.");
  const values = cleanValues(input.values);
  if (!values.length) throw new AdminFormError("VALIDATION_ERROR", "Nhập ít nhất một giá trị.");
  if (values.length > 40) throw new AdminFormError("VALIDATION_ERROR", "Tối đa 40 giá trị cho một thuộc tính.");
  const duplicate = await tx.productAttribute.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("BUSINESS_RULE_ERROR", `Thuộc tính "${name}" đã có.`);
  const data = { name, values, sortOrder: input.sortOrder };
  const row = input.id ? await tx.productAttribute.update({ where: { id: input.id }, data }) : await tx.productAttribute.create({ data });
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "ProductAttribute", entityId: row.id, description: `${input.id ? "Sửa" : "Thêm"} thuộc tính ${name}: ${values.join(", ")}`.slice(0, 1000) } });
  return { id: row.id };
}

export async function deleteAttribute(tx: Prisma.TransactionClient, id: string, userId: string) {
  const row = await tx.productAttribute.delete({ where: { id } });
  // Biến thể đã tạo giữ nguyên thuộc tính của mình; chỉ bỏ khỏi danh sách gợi ý.
  await tx.activityLog.create({ data: { userId, action: "DELETE", entityType: "ProductAttribute", entityId: id, description: `Xóa thuộc tính chuẩn ${row.name}` } });
  return { id };
}

/** Thêm các thuộc tính mẫu cho thời trang (bỏ qua thuộc tính đã có). */
export async function seedDefaultAttributes(tx: Prisma.TransactionClient, userId: string) {
  let created = 0;
  for (const [index, item] of DEFAULT_ATTRIBUTES.entries()) {
    const exists = await tx.productAttribute.findFirst({ where: { name: { equals: item.name, mode: "insensitive" } }, select: { id: true } });
    if (exists) continue;
    await tx.productAttribute.create({ data: { name: item.name, values: item.values, sortOrder: index } });
    created += 1;
  }
  if (created) await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "ProductAttribute", description: `Thêm ${created} thuộc tính mẫu thời trang` } });
  return { created };
}

/** Sắp xếp giá trị theo thứ tự khai báo của thuộc tính chuẩn (S, M, L...), giá trị lạ xếp sau theo ABC. */
export function sortByStandard(values: string[], standard: string[] | undefined) {
  const order = new Map((standard || []).map((value, index) => [value.toLowerCase(), index]));
  return [...values].sort((left, right) => (order.get(left.toLowerCase()) ?? 999) - (order.get(right.toLowerCase()) ?? 999) || left.localeCompare(right, "vi"));
}
