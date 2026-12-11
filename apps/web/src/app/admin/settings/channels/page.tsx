import { requireAdminPageUser } from "@/lib/admin-page";
import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { publicChannel, channelNames } from "@/server/services/sales-channel-service";
import { ChannelsClient } from "./ChannelsClient";
export const dynamic = "force-dynamic";
export default async function ChannelsPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/channels");
  const [rows, branches] = await Promise.all([
    prisma.salesChannel.findMany({ orderBy: { type: "asc" } }),
    prisma.branch.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return <ChannelsClient rows={Object.entries(channelNames).map(([type, name]) => { const row = rows.find(item => item.type === type); return row ? publicChannel(row) : { id: type, type, name, enabled: false, provider: "MOCK", shopId: null, branchId: null, autoSyncStock: false, lastSyncedAt: null, savedSecrets: [] }; })} branches={branches} canWrite={hasPermission(user, "settings:write")} />;
}
