import { cookies } from "next/headers";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { branchQuantityOf, defaultBranchId } from "@/server/services/inventory-service";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";
import { InventoryClient } from "./InventoryClient";

export const dynamic = "force-dynamic";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const user = await requireAdminPageUser("inventory:read", "/admin/inventory");
  const { current } = await currentBranch(user);
  const [branchCount, defaultId] = await Promise.all([prisma.branch.count({ where: { status: "ACTIVE" } }), defaultBranchId(prisma)]);
  const cookieStore = await cookies();
  const params = await searchParams;
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [products, transactions] = await Promise.all([
    prisma.product.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: [{ updatedAt: "desc" }],
      include: {
        category: { select: { name: true } },
        inventory: true,
        branchStocks: { where: { branch: { status: "ACTIVE" } }, orderBy: { branch: { createdAt: "asc" } }, select: { branchId: true, quantity: true, branch: { select: { name: true } } } },
        transactions: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      },
    }),
    prisma.inventoryTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { product: { select: { id: true, name: true, sku: true } }, branch: { select: { name: true } } },
    }),
  ]);

  return (
    <InventoryClient
      sessionToken={sessionToken}
      initialQuery={params.search || ""}
      branch={{ name: current?.name || "", multi: branchCount > 1 }}
      rows={products.map((row) => ({
        productId: row.id,
        name: row.name,
        sku: row.sku,
        categoryName: row.category?.name || null,
        costPrice: Number(row.costPrice),
        salePrice: Number(row.salePrice),
        minStock: row.minStock,
        status: row.status,
        quantity: row.inventory?.quantity || 0,
        reservedQuantity: row.inventory?.reservedQuantity || 0,
        branchQuantity: branchQuantityOf(row.branchStocks, current?.id, defaultId, row.inventory?.quantity || 0),
        branchStocks: row.branchStocks.map((stock) => ({ name: stock.branch.name, quantity: branchQuantityOf(row.branchStocks, stock.branchId, defaultId, row.inventory?.quantity || 0) })),
        updatedAt: row.updatedAt.toISOString(),
        lastTransactionAt: row.transactions[0]?.createdAt.toISOString() || null,
      }))}
      transactions={transactions.map((item) => ({
        id: item.id,
        productId: item.product.id,
        productName: item.product.name,
        sku: item.product.sku,
        type: item.type,
        quantity: item.quantity,
        beforeQuantity: item.beforeQuantity,
        afterQuantity: item.afterQuantity,
        note: item.note,
        branchName: item.branch?.name || null,
        createdAt: item.createdAt.toISOString(),
      }))}
    />
  );
}
