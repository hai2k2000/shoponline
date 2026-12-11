import type { DiscountType, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import type { AppliedPromotion } from "./promotion-engine";
import { Prisma as PrismaValues } from "@/generated/prisma/client";
import { randomBytes } from "node:crypto";
import { promotionSchema, type issueVouchersSchema } from "@/lib/promotion-schema";
import type { z } from "zod";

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

export async function loadSalePromotions(tx: Prisma.TransactionClient, voucherCode?: string | null) {
  const code = voucherCode?.trim().toUpperCase();
  const voucher = code ? await tx.promotionVoucher.findUnique({ where: { code } }) : null;
  if (code && !voucher) throw new AdminFormError("BUSINESS_RULE_ERROR", "Mã voucher không hợp lệ.");
  if (voucher?.usedAt) throw new AdminFormError("BUSINESS_RULE_ERROR", "Voucher đã được sử dụng");
  const rows = await tx.promotion.findMany({ include: { giftProduct: { select: { salePrice: true } } } });
  return { voucher, promotions: rows.map(p => ({ ...p, discountValue: Number(p.discountValue), minOrder: Number(p.minOrder), maxDiscount: p.maxDiscount === null ? null : Number(p.maxDiscount), giftPrice: Number(p.giftProduct?.salePrice ?? 0) })) };
}

export async function recordSalePromotions(tx: Prisma.TransactionClient, orderId: string, applied: AppliedPromotion[], userId: string) {
  for (const p of [...applied].sort((a, b) => a.promotionId.localeCompare(b.promotionId))) {
    const updated = await tx.promotion.updateMany({ where: { id: p.promotionId, status: "ACTIVE", OR: [{ usageLimit: null }, { usedCount: { lt: tx.promotion.fields.usageLimit } }] }, data: { usedCount: { increment: 1 } } });
    if (!updated.count) throw new AdminFormError("BUSINESS_RULE_ERROR", `Chương trình ${p.name} đã hết lượt`);
    if (p.voucherId) {
      const used = await tx.promotionVoucher.updateMany({ where: { id: p.voucherId, promotionId: p.promotionId, usedAt: null }, data: { usedAt: new Date(), orderId } });
      if (!used.count) throw new AdminFormError("BUSINESS_RULE_ERROR", "Voucher đã được sử dụng");
    }
    await tx.orderPromotion.create({ data: { ...p, orderId } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Promotion", entityId: p.promotionId, description: `Áp dụng ${p.name} cho đơn ${orderId}: ${p.amount}` } });
  }
}

export async function savePromotion(tx: Prisma.TransactionClient, input: z.infer<typeof promotionSchema>, userId: string) {
  const { id, tiers, ...fields } = promotionSchema.parse(input);
  for (const [model, ids] of [["product", fields.productIds], ["category", fields.categoryIds], ["brand", fields.brandIds], ["branch", fields.branchIds], ["customerGroup", fields.customerGroupIds]] as const) {
    const unique = [...new Set(ids)];
    let count = 0;
    const where = { id: { in: unique } };
    if (model === "product") count = await tx.product.count({ where });
    if (model === "category") count = await tx.category.count({ where });
    if (model === "brand") count = await tx.brand.count({ where });
    if (model === "branch") count = await tx.branch.count({ where });
    if (model === "customerGroup") count = await tx.customerGroup.count({ where });
    if (count !== unique.length) throw new AdminFormError("VALIDATION_ERROR", "Phạm vi khuyến mại có lựa chọn không tồn tại.");
  }
  if (fields.giftProductId && !await tx.product.count({ where: { id: fields.giftProductId, status: { notIn: ["ARCHIVED", "DRAFT"] } } })) throw new AdminFormError("VALIDATION_ERROR", "Hàng tặng không hợp lệ.");
  if (id) {
    const old = await tx.promotion.findUnique({ where: { id }, include: { _count: { select: { vouchers: true } } } });
    if (!old) throw new AdminFormError("NOT_FOUND", "Không tìm thấy chương trình.");
    if (old.kind !== fields.kind && (old.usedCount > 0 || old._count.vouchers > 0)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không đổi loại chương trình đã sử dụng hoặc phát hành voucher.");
  }
  const data = { ...fields, tiers: tiers ?? PrismaValues.DbNull };
  const row = id ? await tx.promotion.update({ where: { id }, data }) : await tx.promotion.create({ data });
  await tx.activityLog.create({ data: { userId, action: id ? "UPDATE" : "CREATE", entityType: "Promotion", entityId: row.id, description: `${id ? "Cập nhật" : "Tạo"} khuyến mãi ${row.code}` } });
  return { id: row.id };
}

export async function issueVouchers(tx: Prisma.TransactionClient, input: z.infer<typeof issueVouchersSchema>, userId: string) {
  const promotion = await tx.promotion.findUnique({ where: { id: input.promotionId } });
  if (!promotion || promotion.kind !== "VOUCHER") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chọn một đợt voucher.");
  let issued = 0;
  for (let attempt = 0; issued < input.quantity && attempt < 5; attempt++) {
    const data = Array.from({ length: input.quantity - issued }, () => ({ promotionId: promotion.id, code: `${input.prefix.toUpperCase()}${randomBytes(10).toString("hex").toUpperCase()}` }));
    issued += (await tx.promotionVoucher.createMany({ data, skipDuplicates: true })).count;
  }
  if (issued !== input.quantity) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không tạo đủ mã duy nhất, vui lòng thử lại.");
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Promotion", entityId: promotion.id, description: `Phát hành ${issued} voucher cho ${promotion.name}` } });
  return { issued };
}
