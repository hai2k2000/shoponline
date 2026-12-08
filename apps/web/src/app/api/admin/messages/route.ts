import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { dispatchQueuedMessages, queueBirthdayMessages, retryMessage, sendManualMessage } from "@/server/services/messaging-service";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), phone: z.string().trim().min(9).max(20), text: z.string().max(459), customerId: z.string().max(64).nullable().default(null) }),
  z.object({ action: z.literal("birthdays") }),
  z.object({ action: z.literal("dispatch") }),
  z.object({ action: z.literal("retry"), id: z.string().min(1).max(64) }),
]);

/** Tin nhắn Zalo / SMS: gửi tay, gửi sinh nhật, gửi tin đang chờ, gửi lại (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "customers:write", schema,
    async (input, user) => {
      if (input.action === "send") return sendManualMessage(prisma, input, user.id);
      if (input.action === "birthdays") return queueBirthdayMessages(prisma, user.id);
      if (input.action === "retry") return retryMessage(prisma, input.id, user.id);
      return dispatchQueuedMessages(prisma, 100);
    },
    { forbidden: "Bạn không có quyền gửi tin nhắn.", invalid: "Thông tin tin nhắn không hợp lệ.", failed: "Không thể gửi tin nhắn." });
}
