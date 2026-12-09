import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { surchargeAmount, type SurchargeView } from "@/lib/surcharge";

export { surchargeAmount, type SurchargeView };

type Db = Pick<Prisma.TransactionClient, "surcharge">;

export type SurchargeLine = { id: string; code: string; name: string; amount: number };

export const MAX_SURCHARGES_PER_ORDER = 10;

/** Các khoản thu khác đang áp dụng, để thu ngân chọn. */
export async function activeSurcharges(db: Db): Promise<SurchargeView[]> {
  const rows = await db.surcharge.findMany({ where: { status: "ACTIVE" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 50 });
  return rows.map((row) => ({ id: row.id, code: row.code, name: row.name, kind: row.kind, value: Number(row.value), autoApply: row.autoApply }));
}

/**
 * Tính thu khác cho một hóa đơn. `ids` không truyền (undefined/null) = các khoản "tự động đưa vào hóa đơn";
 * truyền mảng = đúng các khoản thu ngân chọn (mảng rỗng = không thu).
 */
export async function resolveSurcharges(db: Db, ids: string[] | null | undefined, base: number): Promise<SurchargeLine[]> {
  const wanted = ids == null ? null : [...new Set(ids)];
  if (wanted && wanted.length > MAX_SURCHARGES_PER_ORDER) throw new AdminFormError("VALIDATION_ERROR", `Tối đa ${MAX_SURCHARGES_PER_ORDER} khoản thu khác mỗi hóa đơn.`);
  if (wanted && !wanted.length) return [];
  const rows = await db.surcharge.findMany({
    where: { status: "ACTIVE", ...(wanted ? { id: { in: wanted } } : { autoApply: true }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    take: MAX_SURCHARGES_PER_ORDER,
  });
  if (wanted && rows.length !== wanted.length) throw new AdminFormError("BUSINESS_RULE_ERROR", "Có khoản thu khác không còn áp dụng. Tải lại màn hình.");
  return rows
    .map((row) => ({ id: row.id, code: row.code, name: row.name, amount: surchargeAmount({ kind: row.kind, value: Number(row.value) }, base) }))
    .filter((line) => line.amount > 0);
}

export type SurchargeInput = { id: string | null; code: string | null; name: string; kind: "AMOUNT" | "PERCENT"; value: number; autoApply: boolean; sortOrder: number };

/** Thêm/sửa khoản thu khác. Mã để trống thì tự sinh THK001, THK002... */
export async function saveSurcharge(tx: Prisma.TransactionClient, input: SurchargeInput, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên khoản thu.");
  if (!Number.isFinite(input.value) || input.value <= 0) throw new AdminFormError("VALIDATION_ERROR", "Giá trị thu phải lớn hơn 0.");
  if (input.kind === "PERCENT" && input.value > 100) throw new AdminFormError("VALIDATION_ERROR", "Tỷ lệ thu tối đa 100%.");
  if (input.kind === "AMOUNT" && input.value > 1_000_000_000) throw new AdminFormError("VALIDATION_ERROR", "Số tiền thu quá lớn.");
  const value = input.kind === "PERCENT" ? Math.round(input.value * 100) / 100 : Math.round(input.value);
  let code = input.code?.trim().toUpperCase() || "";
  if (code && !/^[A-Z0-9_-]{1,20}$/.test(code)) throw new AdminFormError("VALIDATION_ERROR", "Mã thu khác chỉ gồm chữ, số, - và _ (tối đa 20 ký tự).");
  if (!code) {
    const count = await tx.surcharge.count();
    for (let index = count + 1; ; index += 1) {
      code = `THK${String(index).padStart(3, "0")}`;
      if (!(await tx.surcharge.findUnique({ where: { code }, select: { id: true } }))) break;
    }
  }
  const clash = await tx.surcharge.findUnique({ where: { code }, select: { id: true } });
  if (clash && clash.id !== input.id) throw new AdminFormError("BUSINESS_RULE_ERROR", `Mã ${code} đã được dùng.`);
  const data = { code, name, kind: input.kind, value, autoApply: input.autoApply, sortOrder: input.sortOrder };
  let row;
  if (input.id) {
    const current = await tx.surcharge.findUnique({ where: { id: input.id } });
    if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy khoản thu khác.");
    row = await tx.surcharge.update({ where: { id: input.id }, data });
  } else {
    row = await tx.surcharge.create({ data });
  }
  const valueText = input.kind === "PERCENT" ? `${value}%` : `${new Intl.NumberFormat("vi-VN").format(value)} đ`;
  await tx.activityLog.create({ data: { userId, action: input.id ? "UPDATE" : "CREATE", entityType: "Surcharge", entityId: row.id, description: `${input.id ? "Sửa" : "Thêm"} thu khác ${code} ${name}: ${valueText}${input.autoApply ? ", tự động đưa vào hóa đơn" : ""}` } });
  return { id: row.id };
}

export async function setSurchargeStatus(tx: Prisma.TransactionClient, id: string, status: "ACTIVE" | "HIDDEN" | "ARCHIVED", userId: string) {
  const current = await tx.surcharge.findUnique({ where: { id } });
  if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy khoản thu khác.");
  await tx.surcharge.update({ where: { id }, data: { status } });
  const label = status === "ACTIVE" ? "Áp dụng" : status === "HIDDEN" ? "Ngừng áp dụng" : "Xóa";
  await tx.activityLog.create({ data: { userId, action: status === "ARCHIVED" ? "DELETE" : "UPDATE", entityType: "Surcharge", entityId: id, description: `${label} thu khác ${current.code} ${current.name}` } });
  return { id };
}
