import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { handleAdminJson } from "@/lib/admin-json";
import { channelOrderActionSchema } from "@/lib/sales-channel-schema";
import { retryChannelOrder, updateChannelOrderStatus } from "@/server/services/sales-channel-service";
import type { NextRequest } from "next/server";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "settings:write")) return Response.json({ error: "Không có quyền." }, { status: 403 });
  const [logs, orders] = await Promise.all([
    prisma.channelSyncLog.findMany({ include: { channel: { select: { name: true, type: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.channelOrder.findMany({
      select: { id: true, channelId: true, channelOrderCode: true, status: true, error: true, orderId: true, createdAt: true, channel: { select: { name: true, type: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return Response.json({ logs, orders });
}

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", channelOrderActionSchema, async (input, user) => {
    if (input.action === "retry") return retryChannelOrder(input.id, user.id);
    return updateChannelOrderStatus(input.id, input.status, user.id);
  }, { forbidden: "Không có quyền.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể xử lý đơn sàn." });
}
