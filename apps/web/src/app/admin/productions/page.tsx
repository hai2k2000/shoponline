import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { branchQuantityOf, defaultBranchId } from "@/server/services/inventory-service";
import { ProductionsClient } from "./ProductionsClient";

export const dynamic = "force-dynamic";

export default async function ProductionsPage() {
  const user = await requireAdminPageUser("inventory:read", "/admin/productions");
  await requireAdminPageFeature("productions");
  const [{ current }, defaultId] = await Promise.all([currentBranch(user), defaultBranchId(prisma)]);
  const branchId = current?.id ?? defaultId;
  const [docs, products] = await Promise.all([
    prisma.stockDocument.findMany({ where: { type: "PRODUCTION" }, orderBy: { createdAt: "desc" }, take: 500, include: { items: true, branch: { select: { name: true } } } }),
    prisma.product.findMany({
      where: { productType: "MANUFACTURED", status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, unit: true, components: { select: { quantity: true, component: { select: { id: true, name: true, unit: true, costPrice: true, inventory: { select: { quantity: true, reservedQuantity: true } }, branchStocks: { select: { branchId: true, quantity: true } } } } } } },
    }),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(docs.map((doc) => doc.createdById).filter((id): id is string => Boolean(id)))] } }, select: { id: true, name: true, email: true } });
  const userName = new Map(users.map((row) => [row.id, row.name || row.email]));
  return (
    <ProductionsClient
      canWrite={hasPermission(user, "inventory:write")}
      branchName={current?.name || null}
      rows={docs.map((doc) => {
        const output = doc.items.find((item) => item.isOutput);
        return {
          id: doc.id,
          code: doc.code,
          status: doc.status,
          productName: output?.productName || "",
          sku: output?.sku || "",
          quantity: output?.quantity || 0,
          totalValue: Number(doc.totalValue),
          branchName: doc.branch?.name || null,
          note: doc.note,
          createdBy: doc.createdById ? userName.get(doc.createdById) || null : null,
          createdAt: doc.createdAt.toISOString(),
          inputs: doc.items.filter((item) => !item.isOutput).map((item) => ({ name: item.productName, quantity: item.quantity, total: Number(item.total) })),
        };
      })}
      products={products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        components: product.components.map((row) => ({
          id: row.component.id,
          name: row.component.name,
          unit: row.component.unit,
          quantity: row.quantity,
          costPrice: Number(row.component.costPrice),
          available: Math.max(0, Math.min((row.component.inventory?.quantity || 0) - (row.component.inventory?.reservedQuantity || 0), branchQuantityOf(row.component.branchStocks, branchId, defaultId, row.component.inventory?.quantity || 0))),
        })),
      }))}
    />
  );
}
