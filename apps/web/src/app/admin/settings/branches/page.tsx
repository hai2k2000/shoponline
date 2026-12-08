import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { vnTodayIso, vnDateFromIso } from "@/lib/store-settings";
import { BranchesClient } from "./BranchesClient";

export const dynamic = "force-dynamic";

export default async function BranchesPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/branches");
  const monthStart = vnDateFromIso(`${vnTodayIso().slice(0, 7)}-01`);
  const [branches, users, monthSales] = await Promise.all([
    prisma.branch.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], include: { users: { select: { id: true } }, _count: { select: { shifts: { where: { status: "OPEN" } } } } } }),
    prisma.user.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
    prisma.order.groupBy({ by: ["branchId"], where: { orderStatus: "COMPLETED", createdAt: { gte: monthStart } }, _sum: { total: true }, _count: true }),
  ]);
  const sales = new Map(monthSales.map((row) => [row.branchId, { total: Number(row._sum.total || 0), orders: row._count }]));
  return (
    <BranchesClient
      canWrite={hasPermission(user, "settings:write")}
      users={users}
      rows={branches.map((branch) => ({
        id: branch.id,
        name: branch.name,
        code: branch.code,
        address: branch.address,
        phone: branch.phone,
        isDefault: branch.isDefault,
        userIds: branch.users.map((item) => item.id),
        openShifts: branch._count.shifts,
        monthOrders: sales.get(branch.id)?.orders || 0,
        monthSales: sales.get(branch.id)?.total || 0,
      }))}
    />
  );
}
