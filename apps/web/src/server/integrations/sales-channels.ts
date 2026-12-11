import { AdminFormError } from "@/lib/admin-form";
import type { ChannelOrderStatus, SalesChannelType } from "@/generated/prisma/client";

export type ChannelLink = { productId: string; channelSku: string; productName: string; quantity: number };
export type PulledOrder = { channelOrderCode: string; status: ChannelOrderStatus; receiverName: string; receiverPhone: string; note: string; lines: Array<{ channelSku: string; quantity: number }> };
export interface SalesChannelAdapter {
  pushStock(links: ChannelLink[]): Promise<{ pushed: number }>;
  pullOrders(since: Date | null, links: ChannelLink[]): Promise<PulledOrder[]>;
  updateStatus(channelOrderCode: string, status: ChannelOrderStatus): Promise<void>;
  testConnection(): Promise<string>;
}

const channelLabel: Record<SalesChannelType, string> = { SHOPEE: "Shopee", TIKTOK_SHOP: "TikTok Shop", LAZADA: "Lazada", FACEBOOK: "Facebook" };
function unavailable(type: SalesChannelType): SalesChannelAdapter {
  const fail = async (): Promise<never> => { throw new AdminFormError("BUSINESS_RULE_ERROR", `Cần tài khoản ${channelLabel[type]} để kết nối`); };
  return { pushStock: fail, pullOrders: fail, updateStatus: fail, testConnection: fail };
}
function mock(type: SalesChannelType, scope = "default"): SalesChannelAdapter {
  return {
    async pushStock(links) { return { pushed: links.length }; },
    async pullOrders(_since, links) {
      if (!links.length) return [];
      return [
        { channelOrderCode: `MOCK-${type}-${scope}-ORDER-1`, status: "NEW", receiverName: "Khách MOCK", receiverPhone: "0900000000", note: "Đơn giả lập từ kênh bán hàng", lines: [{ channelSku: links[0].channelSku, quantity: 1 }] },
        { channelOrderCode: `MOCK-${type}-${scope}-ORDER-FAILED-1`, status: "NEW", receiverName: "Khách MOCK lỗi", receiverPhone: "0900000001", note: "Đơn giả lập cần liên kết SKU", lines: [{ channelSku: `UNLINKED-${type}-${scope}`, quantity: 1 }] },
      ];
    },
    async updateStatus() {},
    async testConnection() { return "Kết nối MOCK sẵn sàng."; },
  };
}
export function salesChannelAdapter(type: SalesChannelType, provider: string, scope?: string): SalesChannelAdapter { return provider === "MOCK" ? mock(type, scope) : unavailable(type); }
