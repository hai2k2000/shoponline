import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { cancelEInvoice, issueEInvoice, retryEInvoice } from "@/server/services/einvoice-service";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max).nullable().default(null);
const buyer = z.object({ name: text(200), taxCode: text(14), address: text(300), email: text(120), phone: text(20) });
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("issue"), orderId: id, buyer }),
  z.object({ action: z.literal("retry"), id, buyer: buyer.nullable().default(null) }),
  z.object({ action: z.literal("cancel"), id, reason: z.string().trim().min(3).max(300) }),
]);

/** Hóa đơn điện tử: phát hành, thử lại, hủy (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "finance:write", schema,
    async (input, user) => {
      if (input.action === "issue") return issueEInvoice(prisma, input.orderId, input.buyer, user.id);
      if (input.action === "retry") return retryEInvoice(prisma, input.id, input.buyer, user.id);
      await cancelEInvoice(prisma, input.id, input.reason, user.id);
      return { ok: true };
    },
    { forbidden: "Bạn không có quyền xuất hóa đơn điện tử.", invalid: "Thông tin hóa đơn không hợp lệ.", failed: "Không thể xử lý hóa đơn điện tử." });
}
