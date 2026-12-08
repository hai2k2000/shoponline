import type { DiscountType, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

export type PromotionInput = {
  code: string;
  name: string;
  discountType: DiscountType;
  discountValue: number;
  minOrder: number;
  maxDiscount: number | null;
  usageLimit: number | null;
  endsAt: Date | null;
};

export async function createPromotion(tx: Prisma.TransactionClient, input: PromotionInput, userId: string) {
  const promotion = await tx.promotion.create({
    data: {
      code: input.code.toUpperCase(),
      name: input.name,
      discountType: input.discountType,
      discountValue: input.discountValue,
      minOrder: input.minOrder,
      maxDiscount: input.maxDiscount,
      usageLimit: input.usageLimit,
      endsAt: input.endsAt,
      status: "ACTIVE",
    },
  });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Promotion", entityId: promotion.id, description: `Tạo khuyến mãi ${promotion.code}` } });
  return promotion;
}

export async function togglePromotion(tx: Prisma.TransactionClient, id: string, userId: string) {
  const promotion = await tx.promotion.findUnique({ where: { id } });
  if (!promotion) throw new AdminFormError("NOT_FOUND", "Không tìm thấy mã khuyến mãi.");
  const nextStatus = promotion.status === "ACTIVE" ? "HIDDEN" : "ACTIVE";
  const updated = await tx.promotion.update({ where: { id }, data: { status: nextStatus } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Promotion", entityId: updated.id, description: `Đổi trạng thái khuyến mãi ${updated.code} sang ${nextStatus}` } });
  return updated;
}
