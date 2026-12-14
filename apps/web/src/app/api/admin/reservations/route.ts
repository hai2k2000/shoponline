import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { arriveReservation, closeReservation, collectDeposit, saveReservation, settleArrivedDeposit } from "@/server/services/reservation-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    customerId: id.nullable().default(null),
    customerName: z.string().trim().max(120).default(""),
    phone: z.string().trim().max(20).nullable().default(null),
    guests: z.number().int().min(1).max(500),
    arriveAt: z.string().datetime({ offset: true }),
    durationMin: z.number().int().min(15).max(1440).default(120),
    tableIds: z.array(id).max(20).default([]),
    note: z.string().trim().max(300).nullable().default(null),
  }),
  z.object({ action: z.enum(["cancel", "noShow"]), id, reason: z.string().trim().max(200).nullable().default(null), deposit: z.enum(["REFUND", "FORFEIT"]).nullable().default(null) }),
  z.object({ action: z.literal("deposit"), id, amount: z.number().int().positive().max(1_000_000_000), fund: z.enum(["CASH", "BANK"]) }),
  z.object({ action: z.literal("settleDeposit"), id, deposit: z.enum(["REFUND", "FORFEIT"]) }),
  z.object({ action: z.literal("arrive"), id, tableId: id.nullable().default(null) }),
]);

/** Lễ tân đặt bàn: lưu, thu cọc, hủy (hoàn/giữ cọc), khách không đến, nhận bàn (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema,
    async (input, user) => {
      const branchId = input.action === "save" ? (await currentBranch(user)).current?.id ?? null : null;
      return prisma.$transaction(async (tx): Promise<unknown> => {
        if (input.action === "save") return saveReservation(tx, { ...input, arriveAt: new Date(input.arriveAt), branchId }, user.id);
        if (input.action === "arrive") return arriveReservation(tx, input.id, input.tableId, user.id);
        if (input.action === "deposit") return collectDeposit(tx, input.id, input.amount, input.fund, user.id);
        if (input.action === "settleDeposit") return settleArrivedDeposit(tx, input.id, input.deposit, user.id);
        return closeReservation(tx, input.id, input.action === "cancel" ? "CANCELLED" : "NO_SHOW", input.reason, user.id, input.deposit);
      });
    },
    { forbidden: "Bạn không có quyền đặt bàn.", invalid: "Dữ liệu đặt bàn không hợp lệ.", failed: "Không thể lưu đặt bàn.", feature: "reservations" });
}
