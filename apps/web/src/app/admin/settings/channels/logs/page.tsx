import { requireAdminPageUser } from "@/lib/admin-page";
import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { ChannelLogsClient } from "./ChannelLogsClient";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/channels/logs");
  const [logs, orders, channels] = await Promise.all([
    prisma.channelSyncLog.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, channelId: true, action: true, status: true, message: true, createdAt: true } }),
    prisma.channelOrder.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, channelId: true, channelOrderCode: true, orderId: true, status: true, error: true } }),
    prisma.salesChannel.findMany({ select: { id: true, name: true } }),
  ]);
  return <ChannelLogsClient logs={logs.map(row => ({ ...row, createdAt: row.createdAt.toISOString() }))} orders={orders} channels={channels} canWrite={hasPermission(user, "settings:write")} />;
}
