import { z } from "zod";

export const salesChannelType = z.enum(["SHOPEE", "TIKTOK_SHOP", "LAZADA", "FACEBOOK"]);
export const channelActionSchema = z.object({
  action: z.enum(["save", "test", "sync-stock", "pull-orders"]),
  type: salesChannelType,
  enabled: z.boolean().optional(),
  provider: z.enum(["MOCK", "LIVE"]).optional(),
  shopId: z.string().trim().max(100).nullable().optional(),
  branchId: z.string().nullable().optional(),
  autoSyncStock: z.boolean().optional(),
  secrets: z.record(z.string().max(80), z.string().max(4000).nullable()).optional(),
});
export const channelLinkSchema = z.object({
  action: z.enum(["save", "archive"]),
  id: z.string().nullable().optional(),
  channelId: z.string().min(1),
  productId: z.string().min(1),
  channelSku: z.string().trim().min(1).max(200),
  channelItemId: z.string().nullable().optional(),
  channelName: z.string().nullable().optional(),
});
export const channelOrderActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retry"), id: z.string().min(1) }),
  z.object({ action: z.literal("status"), id: z.string().min(1), status: z.enum(["CANCELLED", "COMPLETED"]) }),
]);
