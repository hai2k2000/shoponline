import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

export type CommissionRule = { productId: string | null; categoryId: string | null; kind: "PERCENT" | "AMOUNT"; value: number };

/** Mức hoa hồng của một hàng: theo hàng hóa trước, rồi theo nhóm hàng. */
export function ruleFor(rules: CommissionRule[], productId: string, categoryId: string | null) {
  return rules.find((rule) => rule.productId === productId) || (categoryId ? rules.find((rule) => rule.categoryId === categoryId) : undefined) || null;
}

/** Hoa hồng một dòng hàng: % trên doanh thu dòng (đã phân bổ giảm giá) hoặc số tiền × số lượng. */
export function lineCommission(rule: CommissionRule | null, fallbackPercent: number, revenue: number, quantity: number) {
  if (!rule) return (revenue * fallbackPercent) / 100;
  return rule.kind === "PERCENT" ? (revenue * rule.value) / 100 : quantity * rule.value;
}

export type CommissionTableInput = {
  id: string | null;
  name: string;
  note: string | null;
  lines: Array<{ productId: string | null; categoryId: string | null; kind: "PERCENT" | "AMOUNT"; value: number }>;
  userIds: string[];
};

/** Thêm/sửa bảng hoa hồng: các mức theo hàng/nhóm hàng và nhân viên áp dụng. */
export async function saveCommissionTable(tx: Prisma.TransactionClient, input: CommissionTableInput, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên bảng hoa hồng.");
  if (!input.lines.length) throw new AdminFormError("VALIDATION_ERROR", "Thêm ít nhất một mức hoa hồng.");
  const seen = new Set<string>();
  for (const line of input.lines) {
    if (Boolean(line.productId) === Boolean(line.categoryId)) throw new AdminFormError("VALIDATION_ERROR", "Mỗi mức hoa hồng chọn một hàng hóa hoặc một nhóm hàng.");
    const key = line.productId ? `p:${line.productId}` : `c:${line.categoryId}`;
    if (seen.has(key)) throw new AdminFormError("VALIDATION_ERROR", "Có hàng hóa hoặc nhóm hàng bị lặp trong bảng.");
    seen.add(key);
    if (!Number.isFinite(line.value) || line.value <= 0) throw new AdminFormError("VALIDATION_ERROR", "Mức hoa hồng phải lớn hơn 0.");
    if (line.kind === "PERCENT" && line.value > 100) throw new AdminFormError("VALIDATION_ERROR", "Hoa hồng theo % tối đa 100%.");
  }
  const productIds = input.lines.flatMap((line) => (line.productId ? [line.productId] : []));
  const categoryIds = input.lines.flatMap((line) => (line.categoryId ? [line.categoryId] : []));
  const [products, categories] = await Promise.all([
    productIds.length ? tx.product.count({ where: { id: { in: productIds }, status: { not: "ARCHIVED" } } }) : 0,
    categoryIds.length ? tx.category.count({ where: { id: { in: categoryIds }, status: { not: "ARCHIVED" } } }) : 0,
  ]);
  if (products !== productIds.length || categories !== categoryIds.length) throw new AdminFormError("NOT_FOUND", "Có hàng hóa hoặc nhóm hàng không còn tồn tại.");
  const userIds = [...new Set(input.userIds)];
  if (userIds.length && (await tx.user.count({ where: { id: { in: userIds }, status: { not: "ARCHIVED" } } })) !== userIds.length) throw new AdminFormError("NOT_FOUND", "Có nhân viên không còn tồn tại.");

  const lines = input.lines.map((line) => ({ productId: line.productId, categoryId: line.categoryId, kind: line.kind, value: line.kind === "PERCENT" ? Math.round(line.value * 100) / 100 : Math.round(line.value) }));
  let id = input.id;
  if (id) {
    const current = await tx.commissionTable.findUnique({ where: { id } });
    if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng hoa hồng.");
    await tx.commissionLine.deleteMany({ where: { tableId: id } });
    await tx.commissionTable.update({ where: { id }, data: { name, note: input.note?.trim() || null, lines: { create: lines } } });
    // Staff removed from the table fall back to their own %.
    await tx.user.updateMany({ where: { commissionTableId: id, id: { notIn: userIds } }, data: { commissionTableId: null } });
  } else {
    id = (await tx.commissionTable.create({ data: { name, note: input.note?.trim() || null, lines: { create: lines } } })).id;
  }
  if (userIds.length) await tx.user.updateMany({ where: { id: { in: userIds } }, data: { commissionTableId: id } });
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "CommissionTable", entityId: id, description: `${input.id ? "Sửa" : "Thêm"} bảng hoa hồng ${name}: ${lines.length} mức, ${userIds.length} nhân viên` } });
  return { id };
}

export async function setCommissionTableStatus(tx: Prisma.TransactionClient, id: string, status: "ACTIVE" | "HIDDEN" | "ARCHIVED", userId: string) {
  const current = await tx.commissionTable.findUnique({ where: { id } });
  if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng hoa hồng.");
  await tx.commissionTable.update({ where: { id }, data: { status } });
  if (status === "ARCHIVED") await tx.user.updateMany({ where: { commissionTableId: id }, data: { commissionTableId: null } });
  const label = status === "ACTIVE" ? "Áp dụng" : status === "HIDDEN" ? "Ngừng áp dụng" : "Xóa";
  await tx.activityLog.create({ data: { userId, action: status === "ARCHIVED" ? "DELETE" : "UPDATE", entityType: "CommissionTable", entityId: id, description: `${label} bảng hoa hồng ${current.name}` } });
  return { id };
}
