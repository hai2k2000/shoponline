import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { closeBooking, collectBookingDeposit, saveBooking } from "@/server/services/room-booking-service";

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
]);

/** Lễ tân đặt phòng: lưu, thu cọc, hủy / khách không đến (hoàn hoặc giữ cọc). JSON only. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema,
    async (input, user) => {
      const branchId = input.action === "save" ? (await currentBranch(user)).current?.id ?? null : null;
      return prisma.$transaction(async (tx): Promise<unknown> => {
        if (input.action === "save") return saveBooking(tx, { ...input, checkInAt: new Date(input.checkInAt), checkOutAt: new Date(input.checkOutAt), branchId }, user.id);
        if (input.action === "deposit") return collectBookingDeposit(tx, input.id, input.amount, input.fund, user.id);
        return closeBooking(tx, input.id, input.action === "cancel" ? "CANCELLED" : "NO_SHOW", input.reason, input.deposit, user.id);
      });
    },
    { forbidden: "Bạn không có quyền đặt phòng.", invalid: "Dữ liệu đặt phòng không hợp lệ.", failed: "Không thể lưu đặt phòng.", feature: "rooms" });
}
