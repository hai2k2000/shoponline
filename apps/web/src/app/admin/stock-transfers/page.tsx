import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { branchQuantityOf, defaultBranchId } from "@/server/services/inventory-service";
import { StockTransfersClient } from "./StockTransfersClient";

export const dynamic = "force-dynamic";

export default async function StockTransfersPage() {
  const user = await requireAdminPageUser("inventory:read", "/admin/stock-transfers");
  await requireAdminPageFeature("store");
  const { current, branches: myBranches } = await currentBranch(user);
  const [transfers, products, allBranches] = await Promise.all([
    prisma.stockTransfer.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
      include: {
        fromBranch: { select: { name: true } },
        toBranch: { select: { name: true } },
        items: { select: { productId: true, quantity: true } },
      },
    }),
    prisma.product.findMany({
      where: { status: { not: "ARCHIVED" }, productType: { in: ["GOODS", "MANUFACTURED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, inventory: { select: { quantity: true } }, branchStocks: { select: { branchId: true, quantity: true } } },
    }),
    prisma.branch.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
  ]);
  const defaultId = await defaultBranchId(prisma);
  const creatorIds = [...new Set(transfers.map((transfer) => transfer.createdById).filter((id): id is string => Boolean(id)))];
  const creators = new Map((await prisma.user.findMany({ where: { id: { in: creatorIds } }, select: { id: true, name: true } })).map((row) => [row.id, row.name]));
  return (
    <StockTransfersClient
      canWrite={hasPermission(user, "inventory:write")}
      currentBranchId={current?.id || null}
      myBranchIds={myBranches.map((branch) => branch.id)}
      branches={allBranches}
      products={products.map((product) => ({ id: product.id, name: product.name, sku: product.sku, stock: Object.fromEntries(allBranches.map((branch) => [branch.id, branchQuantityOf(product.branchStocks, branch.id, defaultId, product.inventory?.quantity || 0)])) }))}
      rows={transfers.map((transfer) => ({
        id: transfer.id,
        code: transfer.code,
        fromBranchId: transfer.fromBranchId,
        toBranchId: transfer.toBranchId,
        fromName: transfer.fromBranch.name,
        toName: transfer.toBranch.name,
        status: transfer.status,
        note: transfer.note,
        totalQuantity: transfer.totalQuantity,
        createdBy: (transfer.createdById && creators.get(transfer.createdById)) || "",
        createdAt: transfer.createdAt.toISOString(),
        completedAt: transfer.completedAt?.toISOString() || null,
        items: transfer.items,
      }))}
    />
  );
}
