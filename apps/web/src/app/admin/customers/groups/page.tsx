import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { CustomerGroupsClient } from "./CustomerGroupsClient";

export const dynamic = "force-dynamic";

export default async function CustomerGroupsPage() {
  const user = await requireAdminPageUser("customers:read", "/admin/customers/groups");
  const groups = await prisma.customerGroup.findMany({
    where: { status: { not: "ARCHIVED" } },
    orderBy: { name: "asc" },
    include: { customers: { where: { status: { not: "ARCHIVED" } }, select: { totalSpent: true, points: true } } },
  });
  return (
    <CustomerGroupsClient
      canWrite={hasPermission(user, "customers:write")}
      rows={groups.map((row) => ({
        id: row.id,
        name: row.name,
        discountPercent: Number(row.discountPercent),
        note: row.note,
        customers: row.customers.length,
        totalSpent: row.customers.reduce((sum, customer) => sum + Number(customer.totalSpent), 0),
        points: row.customers.reduce((sum, customer) => sum + customer.points, 0),
      }))}
    />
  );
}
