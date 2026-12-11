import { z } from "zod";

const text = z.string().trim().max(500).nullable().optional();
const money = z.number().finite().min(0).max(1_000_000_000_000);
export const deliverySchema = z.object({
  partnerId: z.string().min(1).max(64).nullable().default(null),
  carrier: z.string().trim().max(150).default(""),
  shippingFee: money.default(0),
  feePayer: z.enum(["SHOP", "CUSTOMER"]).default("SHOP"),
  weightGram: z.number().int().min(0).max(100_000_000).nullable().optional(),
  receiverName: text,
  receiverPhone: z.string().trim().max(30).nullable().optional(),
  receiverAddress: text,
});
export const shipmentSaveSchema = deliverySchema.extend({
  id: z.string().max(64).optional(), orderId: z.string().min(1).max(64),
  codAmount: money.optional(), service: text, trackingCode: text, note: text,
  status: z.enum(["PENDING", "PACKED", "SHIPPED", "DELIVERED", "FAILED", "RETURNED"]).default("PENDING"),
});
export const deliveryPartnerSchema = z.object({
  id: z.string().max(64).optional(), name: z.string().trim().min(1).max(150),
  type: z.enum(["SELF", "GHN", "GHTK", "VIETTEL_POST", "OTHER"]),
  phone: text, note: text, status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
  config: z.record(z.string().max(100), z.string().max(2000)).nullable().optional(),
});
export const codCreateSchema = z.object({ partnerId: z.string().min(1).max(64), shipmentIds: z.array(z.string().min(1).max(64)).min(1).max(200), fund: z.enum(["CASH", "BANK"]).default("BANK"), note: text });
export const codActionSchema = z.object({ id: z.string().min(1).max(64), action: z.enum(["complete", "cancel"]) });
export const deliveryPushSchema = z.object({ id: z.string().min(1).max(64), mock: z.boolean().default(false) });
