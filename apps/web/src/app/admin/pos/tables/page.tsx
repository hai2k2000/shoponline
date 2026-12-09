import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { activeSurcharges } from "@/server/services/surcharge-service";
import { optionGroupsByProduct } from "@/server/services/dish-option-service";
import { TablePosClient } from "./TablePosClient";

export const dynamic = "force-dynamic";

export default async function TablePosPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/pos/tables");
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  const [areas, tables, products] = await Promise.all([
    prisma.diningArea.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.diningTable.findMany({
      where: { status: "ACTIVE", ...branchWhere },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        areaId: true,
        seats: true,
        tabs: {
          where: { status: "OPEN" },
          take: 1,
          select: { id: true, code: true, guests: true, note: true, openedAt: true, items: { orderBy: { createdAt: "asc" }, select: { id: true, productId: true, productName: true, unitName: true, quantity: true, price: true, options: true, note: true, kitchenStatus: true, source: true, cancelReason: true, cancelSource: true } } },
        },
      },
    }),
    prisma.product.findMany({
      where: { status: { in: ["ACTIVE", "HIDDEN"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, salePrice: true, promotionPrice: true, thumbnail: true, unit: true, categoryId: true, soldOutAt: true, category: { select: { name: true } }, units: { orderBy: { conversion: "asc" }, select: { id: true, name: true, salePrice: true } } },
    }),
  ]);
  const optionGroups = await optionGroupsByProduct(prisma, products);
  return (
    <TablePosClient
      surcharges={await activeSurcharges(prisma)}
      canWrite={hasPermission(user, "orders:write")}
      areas={areas}
      tables={tables.map((table) => {
        const tab = table.tabs[0];
        return {
          id: table.id,
          name: table.name,
          areaId: table.areaId,
          seats: table.seats,
          tab: tab ? { id: tab.id, code: tab.code, guests: tab.guests, note: tab.note, openedAt: tab.openedAt.toISOString(), items: tab.items.map((item) => ({ ...item, price: Number(item.price) })) } : null,
        };
      })}
      products={products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        price: Number(product.promotionPrice || product.salePrice),
        unit: product.unit,
        thumbnail: product.thumbnail,
        categoryName: product.category?.name || "Khác",
        units: product.units.map((unit) => ({ id: unit.id, name: unit.name, price: Number(unit.salePrice) })),
        optionGroups: optionGroups.get(product.id) || [],
        soldOut: Boolean(product.soldOutAt),
      }))}
    />
  );
}
