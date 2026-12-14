import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { kitchenReturnItem, setKitchenStatus, setProductsSoldOut } from "@/server/services/table-service";

const id = z.string().min(1).max(64);
const schema = z.union([
  z.object({ action: z.literal("status").default("status"), itemIds: z.array(id).min(1).max(300), status: z.enum(["COOKING", "READY", "SERVED"]) }),
  z.object({ action: z.literal("return"), itemId: id, quantity: z.number().int().min(1).max(1000), reason: z.string().trim().min(1).max(200), markSoldOut: z.boolean().default(false) }),
  z.object({ action: z.literal("soldOut"), productIds: z.array(id).min(1).max(200), soldOut: z.boolean() }),
]);

/** Màn hình bếp, bar: cập nhật trạng thái chế biến, trả món, báo hết món (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema,
    (input, user) => prisma.$transaction(async (tx): Promise<unknown> => {
      if (input.action === "return") return kitchenReturnItem(tx, input.itemId, input, user.id);
      if (input.action === "soldOut") return setProductsSoldOut(tx, input.productIds, input.soldOut, user.id);
      return setKitchenStatus(tx, input.itemIds, input.status, user.id);
    }),
    { forbidden: "Bạn không có quyền cập nhật bếp.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể cập nhật món.", feature: "kitchen" });
}
