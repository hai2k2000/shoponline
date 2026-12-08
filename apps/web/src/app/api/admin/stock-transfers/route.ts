import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { assertBranchAccess } from "@/server/services/branch-service";
import { cancelTransfer, completeTransfer, MAX_TRANSFER_LINES, saveTransfer } from "@/server/services/stock-transfer-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    fromBranchId: id,
    toBranchId: id,
    note: z.string().trim().max(300).nullable().default(null),
    items: z.array(z.object({ productId: id, quantity: z.number().int().min(1).max(1_000_000) })).min(1).max(MAX_TRANSFER_LINES),
    complete: z.boolean().default(false),
  }),
  z.object({ action: z.literal("complete"), id }),
  z.object({ action: z.literal("cancel"), id }),
]);

/** Phiếu chuyển hàng giữa chi nhánh (JSON only). The sender must have access to the sending branch. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "inventory:write", schema,
    (input, user) => prisma.$transaction(async (tx) => {
      if (input.action === "save") {
        await assertBranchAccess(tx, user, input.fromBranchId);
        return saveTransfer(tx, { id: input.id, fromBranchId: input.fromBranchId, toBranchId: input.toBranchId, note: input.note || null, items: input.items, complete: input.complete }, user.id);
      }
      const transfer = await tx.stockTransfer.findUnique({ where: { id: input.id }, select: { fromBranchId: true } });
      if (transfer) await assertBranchAccess(tx, user, transfer.fromBranchId);
      return input.action === "complete" ? completeTransfer(tx, input.id, user.id) : cancelTransfer(tx, input.id, user.id);
    }, { timeout: 30_000 }),
    { forbidden: "Bạn không có quyền chuyển hàng.", invalid: "Dữ liệu phiếu chuyển hàng không hợp lệ.", duplicate: "Mã phiếu bị trùng, vui lòng thử lại.", failed: "Không thể lưu phiếu chuyển hàng." });
}
