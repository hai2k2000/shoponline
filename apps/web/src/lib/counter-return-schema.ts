import { z } from "zod";
import { COUNTER_REFUND_METHODS } from "@/server/services/return-service";

/** Trả hàng tại quầy (dùng cho trả hàng và đổi hàng). */
export const counterReturnSchema = z.object({
  orderId: z.string().min(1).max(64),
  items: z.array(z.object({ orderItemId: z.string().min(1).max(64), quantity: z.number().int().min(0).max(100_000) })).min(1).max(200),
  reason: z.string().trim().max(200).default(""),
  fee: z.number().finite().min(0).max(1_000_000_000).default(0),
  refundMethod: z.enum(COUNTER_REFUND_METHODS).default("CASH"),
  allowExpired: z.boolean().default(false),
  note: z.string().trim().max(500).nullable().default(null),
});
