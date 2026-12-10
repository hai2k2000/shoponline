import { z } from "zod";

export const promotionKinds = ["INVOICE", "ITEM_DISCOUNT", "BUY_X_GET_Y", "QUANTITY_TIER", "VOUCHER"] as const;
export const promotionLabels = { INVOICE: "Giảm hóa đơn", ITEM_DISCOUNT: "Giảm hàng", BUY_X_GET_Y: "Mua X tặng Y", QUANTITY_TIER: "Giảm theo số lượng", VOUCHER: "Đợt voucher" };
const ids = z.array(z.string().min(1).max(64)).max(1000).default([]);
const amount = z.number().finite().min(0).max(1_000_000_000_000);
const date = z.coerce.date().nullable().default(null);
export const promotionSchema = z.object({
  id: z.string().min(1).optional(),
  code: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/).transform(s => s.toUpperCase()),
  name: z.string().trim().min(1).max(200),
  kind: z.enum(promotionKinds).default("INVOICE"),
  discountType: z.enum(["FIXED", "PERCENT"]).default("FIXED"), discountValue: amount,
  minOrder: amount.default(0), maxDiscount: amount.nullable().default(null),
  usageLimit: z.number().int().positive().nullable().default(null),
  startsAt: date, endsAt: date,
  productIds: ids, categoryIds: ids, brandIds: ids, branchIds: ids, customerGroupIds: ids,
  buyQuantity: z.number().int().positive().max(100000).nullable().default(null),
  giftProductId: z.string().min(1).nullable().default(null), giftQuantity: z.number().int().positive().max(100000).nullable().default(null),
  tiers: z.array(z.object({ minQuantity: z.number().int().positive(), percent: z.number().finite().positive().max(100) })).max(100).nullable().default(null),
  timeFrom: z.number().int().min(0).max(1439).nullable().default(null), timeTo: z.number().int().min(0).max(1439).nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
}).superRefine((v, ctx) => {
  const invalid = (message: string) => ctx.addIssue({ code: "custom", message });
  if (v.discountType === "PERCENT" && v.discountValue > 100) invalid("Phần trăm không vượt 100.");
  if (v.startsAt && v.endsAt && v.startsAt > v.endsAt) invalid("Ngày kết thúc phải sau ngày bắt đầu.");
  if ((v.timeFrom === null) !== (v.timeTo === null)) invalid("Nhập cả giờ bắt đầu và kết thúc.");
  if (v.kind === "BUY_X_GET_Y" && (!v.buyQuantity || !v.giftQuantity || !v.giftProductId)) invalid("Nhập số lượng mua, hàng tặng và số lượng tặng.");
  if (v.kind === "QUANTITY_TIER" && (!v.tiers?.length || v.tiers.some((t, i) => i > 0 && t.minQuantity <= v.tiers![i - 1].minQuantity))) invalid("Bậc số lượng phải tăng dần.");
});
export const issueVouchersSchema = z.object({ promotionId: z.string().min(1), quantity: z.number().int().min(1).max(1000), prefix: z.string().trim().max(20).regex(/^[A-Za-z0-9]*$/).default("") });
export const previewPromotionsSchema = z.object({
  items: z.array(z.object({ productId: z.string().min(1).max(64), quantity: z.number().int().positive().max(100000), unitId: z.string().nullable().optional(), optionIds: z.array(z.string()).max(10).optional() })).min(1).max(200),
  customerId: z.string().nullable().default(null), branchId: z.string().nullable().optional(), priceBookId: z.string().nullable().optional(),
  customerOrderId: z.string().nullable().optional(),
  voucherCode: z.string().trim().max(80).nullable().optional(), promotionIds: ids,
});
