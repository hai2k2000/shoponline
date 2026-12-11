import { randomUUID } from "node:crypto";
import { AdminFormError } from "@/lib/admin-form";

export interface DeliveryAdapter {
  createShipment(input: { id: string; receiverName: string | null; receiverPhone: string | null; receiverAddress: string | null; codAmount: number; config: Record<string, string> }): Promise<{ trackingCode: string }>;
  getStatus(trackingCode: string): Promise<"PENDING" | "SHIPPED" | "DELIVERED">;
  cancel(trackingCode: string): Promise<void>;
}

export function deliveryAdapter(type: string): DeliveryAdapter {
  if (type === "MOCK") return {
    async createShipment() { return { trackingCode: `MOCK-${randomUUID()}` }; },
    async getStatus() { return "SHIPPED"; },
    async cancel() {},
  };
  const name = ({ GHN: "GHN", GHTK: "GHTK", VIETTEL_POST: "Viettel Post", SELF: "tự giao", OTHER: "đối tác" } as Record<string, string>)[type] || type;
  const unavailable = async (): Promise<never> => { throw new AdminFormError("BUSINESS_RULE_ERROR", `Cần tài khoản ${name} để kết nối`); };
  return { createShipment: unavailable, getStatus: unavailable, cancel: unavailable };
}
