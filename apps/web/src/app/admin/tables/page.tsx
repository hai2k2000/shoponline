import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { TablesClient } from "./TablesClient";

export const dynamic = "force-dynamic";

export default async function TablesPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/tables");
  await requireAdminPageFeature("tables");
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  const [areas, tables, setting] = await Promise.all([
    prisma.diningArea.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, sortOrder: true } }),
    prisma.diningTable.findMany({
      where: { status: "ACTIVE", ...branchWhere },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, areaId: true, seats: true, sortOrder: true, note: true, qrToken: true, tabs: { where: { status: "OPEN" }, select: { id: true } } },
    }),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { qrOrderingEnabled: true, storeName: true } }),
  ]);
  return (
    <TablesClient
      canWrite={hasPermission(user, "settings:write")}
      branchName={current?.name || null}
      qrEnabled={Boolean(setting?.qrOrderingEnabled)}
      storeName={setting?.storeName || "ShopOnline"}
      areas={areas}
      tables={tables.map(({ tabs, ...table }) => ({ ...table, busy: tabs.length > 0 }))}
    />
  );
}
