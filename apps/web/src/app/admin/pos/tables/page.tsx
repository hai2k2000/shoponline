import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { activeSurcharges } from "@/server/services/surcharge-service";
import { remindUpcomingReservations } from "@/server/services/reservation-service";
import { optionGroupsByProduct } from "@/server/services/dish-option-service";
import { TablePosClient } from "./TablePosClient";

export const dynamic = "force-dynamic";

/** Đặt bàn cần đánh dấu: khách trễ tới 1 giờ và lượt đặt trong 12 giờ tới. */
function reservationWindow() {
  const now = Date.now();
  return { gte: new Date(now - 3_600_000), lte: new Date(now + 12 * 3_600_000) };
}

export default async function TablePosPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/pos/tables");
  await requireAdminPageFeature("tables");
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
  await remindUpcomingReservations(prisma);
  // Đặt bàn sắp tới (12 giờ tới, kể cả khách trễ 1 giờ) để đánh dấu bàn đã có khách đặt.
  const reservations = await prisma.reservation.findMany({
    where: { status: { in: ["PENDING", "CONFIRMED"] }, arriveAt: reservationWindow() },
    orderBy: { arriveAt: "asc" },
    select: { arriveAt: true, customerName: true, guests: true, tables: { select: { id: true } } },
  });
  const reservedByTable = new Map<string, { at: string; name: string; guests: number }>();
  for (const row of reservations) for (const table of row.tables) if (!reservedByTable.has(table.id)) reservedByTable.set(table.id, { at: row.arriveAt.toISOString(), name: row.customerName, guests: row.guests });
  const openTabIds = tables.flatMap((table) => table.tabs.map((tab) => tab.id));
  const deposits = openTabIds.length ? await prisma.reservation.findMany({ where: { tableOrderId: { in: openTabIds }, depositStatus: "HELD" }, select: { tableOrderId: true, depositAmount: true } }) : [];
  const depositByTab = new Map(deposits.map((row) => [row.tableOrderId as string, Number(row.depositAmount)]));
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
          reservation: reservedByTable.get(table.id) || null,
          tab: tab ? { id: tab.id, code: tab.code, deposit: depositByTab.get(tab.id) || 0, guests: tab.guests, note: tab.note, openedAt: tab.openedAt.toISOString(), items: tab.items.map((item) => ({ ...item, price: Number(item.price) })) } : null,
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
