import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/admin-api";
import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { channelActionSchema } from "@/lib/sales-channel-schema";
import { prisma } from "@/lib/prisma";
import { publicChannel, pullOrders, saveChannel, syncStock, testChannel } from "@/server/services/sales-channel-service";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "settings:write")) {
    return Response.json({ error: "Không có quyền." }, { status: 403 });
  }
  const rows = await prisma.salesChannel.findMany({ orderBy: { type: "asc" } });
  return Response.json(rows.map(publicChannel));
}

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", channelActionSchema, async (input, user) => {
    if (input.action === "save") return saveChannel(input, user.id);
    if (input.action === "test") return testChannel(input.type, user.id);
    if (input.action === "sync-stock") return syncStock(input.type, user.id);
    return pullOrders(input.type, user.id);
  }, {
    forbidden: "Không có quyền.",
    invalid: "Dữ liệu không hợp lệ.",
    failed: "Không thể xử lý kênh bán hàng.",
  });
}
