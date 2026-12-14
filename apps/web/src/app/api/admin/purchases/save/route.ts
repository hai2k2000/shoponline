import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { MAX_PURCHASE_LINES, receivePurchase, savePurchase } from "@/server/services/purchase-service";

const id = z.string().min(1).max(64);
const money = z.number().min(0).max(1e12);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const vnDay = (value: string) => new Date(`${value}T00:00:00+07:00`);
const payment = z.object({ paidAmount: money, fund: z.enum(["CASH", "BANK"]).default("CASH") });
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    supplierId: id.nullable().default(null),
    items: z.array(z.object({ productId: id, quantity: z.number().int().min(1).max(1_000_000), costPrice: money, batchCode: z.string().trim().max(40).regex(/^[\w./-]*$/).nullable().default(null), expiryDate: day.nullable().default(null) })).min(1).max(MAX_PURCHASE_LINES),
    discount: money.default(0),
    shippingFee: money.default(0),
    expectedAt: day.nullable().default(null),
    note: z.string().trim().max(500).nullable().default(null),
    receive: payment.nullable().default(null),
  }),
  z.object({ action: z.literal("receive"), id, payment }),
]);

/** Phiếu nhập hàng nhiều dòng (JSON only): lưu đặt hàng, hoặc hoàn thành nhập kèm tiền trả nhà cung cấp. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "purchases:write", schema,
    async (input, user) => {
      if (input.action === "receive") {
        const row = await prisma.$transaction((tx) => receivePurchase(tx, input.id, input.payment, user.id), { timeout: 30_000 });
        return { id: row.id, code: row.code, status: row.status };
      }
      const branch = await currentBranch(user);
      const expectedAt = input.expectedAt ? vnDay(input.expectedAt) : null;
      const items = input.items.map((item) => ({ ...item, expiryDate: item.expiryDate ? vnDay(item.expiryDate) : null }));
      const row = await prisma.$transaction((tx) => savePurchase(tx, { ...input, items, expectedAt, note: input.note || null }, user.id, branch.current?.id ?? null), { timeout: 30_000 });
      return { id: row.id, code: row.code, status: row.status };
    },
    { forbidden: "Bạn không có quyền nhập hàng.", invalid: "Dữ liệu phiếu nhập không hợp lệ.", duplicate: "Mã phiếu bị trùng, vui lòng thử lại.", failed: "Không thể lưu phiếu nhập." });
}
