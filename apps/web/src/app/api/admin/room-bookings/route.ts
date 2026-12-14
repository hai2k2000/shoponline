import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { addStayItem, checkInBooking, checkOutBooking, closeBooking, collectBookingDeposit, removeStayItem, saveBooking } from "@/server/services/room-booking-service";
import { pushAutoChannels } from "@/server/services/ota-service";
import { setRoomClean } from "@/server/services/room-service";

const id = z.string().min(1).max(64);
const fund = z.enum(["CASH", "BANK"]);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    customerId: id.nullable().default(null),
    customerName: z.string().trim().max(120).default(""),
    phone: z.string().trim().max(20).nullable().default(null),
    channel: z.string().trim().max(60).default(""),
    roomTypeId: id,
    roomId: id.nullable().default(null),
    stayType: z.enum(["NIGHT", "SESSION", "HOUR"]),
    checkInAt: z.string().datetime({ offset: true }),
    checkOutAt: z.string().datetime({ offset: true }),
    adults: z.number().int().min(1).max(50),
    children: z.number().int().min(0).max(50).default(0),
    note: z.string().trim().max(300).nullable().default(null),
    deposit: z.object({ amount: z.number().int().min(0).max(1_000_000_000), fund }).nullable().default(null),
  }),
  z.object({ action: z.literal("deposit"), id, amount: z.number().int().positive().max(1_000_000_000), fund }),
  z.object({ action: z.enum(["cancel", "noShow"]), id, reason: z.string().trim().max(200).nullable().default(null), deposit: z.enum(["REFUND", "FORFEIT"]).nullable().default(null) }),
  z.object({ action: z.literal("checkIn"), id, roomId: id.nullable().default(null) }),
  z.object({ action: z.literal("addItem"), id, productId: id, unitId: id.nullable().default(null), quantity: z.number().int().min(1).max(1000) }),
  z.object({ action: z.literal("removeItem"), itemId: id }),
  z.object({
    action: z.literal("checkOut"), id,
    paymentMethod: z.enum(["CASH", "TRANSFER", "CARD"]),
    discount: z.number().int().min(0).max(1_000_000_000).default(0),
    amountPaid: z.number().int().min(0).max(10_000_000_000).nullable().default(null),
    cashReceived: z.number().int().min(0).max(10_000_000_000).nullable().default(null),
    splits: z.array(z.object({ method: z.enum(["CASH", "TRANSFER", "CARD"]), amount: z.number().int().min(0).max(10_000_000_000) })).max(3).nullable().default(null),
    reference: z.string().trim().max(100).nullable().default(null),
  }),
  z.object({ action: z.literal("setClean"), roomId: id, clean: z.boolean() }),
]);

/** Lễ tân: đặt phòng, cọc, hủy, nhận phòng, dịch vụ trong phòng, trả phòng (lập hóa đơn), báo dọn phòng. JSON only. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema,
    async (input, user) => {
      const branchId = input.action === "save" || input.action === "checkOut" ? (await currentBranch(user)).current?.id ?? null : null;
      // Room availability changed: push it to auto-sync OTA channels right after the response.
      if (["save", "cancel", "noShow", "checkOut"].includes(input.action)) after(() => pushAutoChannels(prisma).catch((error) => console.error("OTA push failed", error)));
      return prisma.$transaction(async (tx): Promise<unknown> => {
        if (input.action === "save") return saveBooking(tx, { ...input, checkInAt: new Date(input.checkInAt), checkOutAt: new Date(input.checkOutAt), branchId }, user.id);
        if (input.action === "deposit") return collectBookingDeposit(tx, input.id, input.amount, input.fund, user.id);
        if (input.action === "checkIn") return checkInBooking(tx, input.id, input.roomId, user.id);
        if (input.action === "addItem") return addStayItem(tx, input.id, input, user.id);
        if (input.action === "removeItem") return removeStayItem(tx, input.itemId, user.id);
        if (input.action === "checkOut") return checkOutBooking(tx, input.id, { ...input, branchId }, user.id);
        if (input.action === "setClean") return setRoomClean(tx, input.roomId, input.clean, user.id);
        return closeBooking(tx, input.id, input.action === "cancel" ? "CANCELLED" : "NO_SHOW", input.reason, input.deposit, user.id);
      });
    },
    { forbidden: "Bạn không có quyền đặt phòng.", invalid: "Dữ liệu đặt phòng không hợp lệ.", failed: "Không thể lưu đặt phòng.", feature: "rooms" });
}
