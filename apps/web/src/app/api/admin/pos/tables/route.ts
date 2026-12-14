import { assertAdminFeature } from "@/lib/admin-feature";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { dispatchQueuedMessages } from "@/server/services/messaging-service";
import { addTabItems, cancelTab, moveTab, openTab, payTab, sendTabToKitchen, setProductsSoldOut, updateTabItem } from "@/server/services/table-service";

const id = z.string().min(1).max(64);
const money = z.number().finite().min(0).max(1_000_000_000_000);
const item = z.object({ productId: id, unitId: id.nullable().default(null), quantity: z.number().int().min(1).max(1000), note: z.string().trim().max(120).nullable().default(null), optionIds: z.array(id).max(10).default([]) });
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), tableId: id, guests: z.number().int().min(1).max(500).default(1), note: z.string().trim().max(200).nullable().default(null), items: z.array(item).max(100).default([]) }),
  z.object({ action: z.literal("addItems"), tabId: id, items: z.array(item).min(1).max(100) }),
  z.object({ action: z.literal("updateItem"), itemId: id, quantity: z.number().int().min(0).max(1000), note: z.string().trim().max(120).nullable().default(null), reason: z.string().trim().max(200).nullable().default(null) }),
  z.object({ action: z.literal("soldOut"), productIds: z.array(id).min(1).max(200), soldOut: z.boolean() }),
  z.object({ action: z.literal("sendKitchen"), tabId: id }),
  z.object({ action: z.literal("move"), tabId: id, toTableId: id }),
  z.object({ action: z.literal("cancel"), tabId: id, reason: z.string().trim().max(200).nullable().default(null) }),
  z.object({
    action: z.literal("pay"),
    tabId: id,
    customerId: id.nullable().default(null),
    discount: money.default(0),
    paymentMethod: z.enum(["CASH", "TRANSFER", "CARD"]).default("CASH"),
    amountPaid: money.nullable().default(null),
    cashReceived: money.nullable().default(null),
    splits: z.array(z.object({ method: z.enum(["CASH", "TRANSFER", "CARD"]), amount: money })).max(3).nullable().default(null),
    reference: z.string().trim().max(80).nullable().default(null),
    surchargeIds: z.array(id).max(10).nullable().default(null),
  }),
]);

/** Thu ngân phòng bàn: mở bàn, gọi món, báo bếp, chuyển/gộp bàn, hủy, thanh toán (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema,
    async (input, user) => {
      if (input.action === "sendKitchen" || input.action === "soldOut") await assertAdminFeature("kitchen");
      if ((input.action === "open" || input.action === "addItems") && input.items.some((item) => item.optionIds.length)) await assertAdminFeature("dishOptions");
      const branchId = input.action === "pay" ? (await currentBranch(user)).current?.id ?? null : null;
      return prisma.$transaction(async (tx) => {
        switch (input.action) {
          case "open": {
            const tab = await openTab(tx, input.tableId, { guests: input.guests, note: input.note || null }, user.id);
            if (input.items.length) await addTabItems(tx, tab.id, input.items, "STAFF", user.id);
            return { tabId: tab.id };
          }
          case "addItems": return addTabItems(tx, input.tabId, input.items, "STAFF", user.id);
          case "updateItem": return updateTabItem(tx, input.itemId, { quantity: input.quantity, note: input.note || null, reason: input.reason }, user.id);
          case "soldOut": return setProductsSoldOut(tx, input.productIds, input.soldOut, user.id);
          case "sendKitchen": return sendTabToKitchen(tx, input.tabId, user.id);
          case "move": return moveTab(tx, input.tabId, input.toTableId, user.id);
          case "cancel": return cancelTab(tx, input.tabId, input.reason || null, user.id).then(() => ({ ok: true }));
          default: {
            const sale = await payTab(tx, input.tabId, { ...input, branchId }, user.id);
            if (sale.customerName) after(() => dispatchQueuedMessages(prisma).catch((error) => console.error("Message dispatch failed", error)));
            return { sale };
          }
        }
      }, { timeout: 30_000 });
    },
    { forbidden: "Bạn không có quyền bán hàng.", invalid: "Dữ liệu gọi món không hợp lệ.", duplicate: "Mã phiếu bị trùng, vui lòng thử lại.", failed: "Không thể lưu phiếu gọi món.", feature: "tables" });
}
