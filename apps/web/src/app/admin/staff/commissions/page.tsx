import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { CommissionsClient } from "./CommissionsClient";

export const dynamic = "force-dynamic";

export default async function CommissionsPage() {
  const user = await requireAdminPageUser("users:read", "/admin/staff/commissions");
  const [tables, products, categories, users] = await Promise.all([
    prisma.commissionTable.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, include: { lines: true, users: { select: { id: true, name: true } } } }),
    prisma.product.findMany({ where: { status: { in: ["ACTIVE", "HIDDEN"] } }, orderBy: { name: "asc" }, take: 2000, select: { id: true, name: true, sku: true, salePrice: true } }),
    prisma.category.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, commissionPercent: true, commissionTableId: true } }),
  ]);
  return (
    <CommissionsClient
      canWrite={hasPermission(user, "users:write")}
      products={products.map((product) => ({ id: product.id, name: product.name, sku: product.sku, price: Number(product.salePrice) }))}
      categories={categories}
      users={users.map((item) => ({ id: item.id, name: item.name, percent: Number(item.commissionPercent), tableId: item.commissionTableId }))}
      rows={tables.map((table) => ({
        id: table.id,
        name: table.name,
        note: table.note,
        status: table.status,
        lines: table.lines.map((line) => ({ productId: line.productId, categoryId: line.categoryId, kind: line.kind, value: Number(line.value) })),
        users: table.users,
      }))}
    />
  );
}
