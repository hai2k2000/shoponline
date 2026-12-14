import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { menuForSoldOut } from "@/server/services/table-service";
import { KitchenClient } from "./KitchenClient";

export const dynamic = "force-dynamic";

/** Món báo bếp trong 24 giờ qua (món cũ hơn coi như đã bỏ quên, không hiện nữa). */
function kitchenWindowStart() {
  return new Date(Date.now() - 24 * 3_600_000);
}

export default async function KitchenPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/kitchen");
  await requireAdminPageFeature("kitchen");
  const { current } = await currentBranch(user);
  const since = kitchenWindowStart();
  const items = await prisma.tableOrderItem.findMany({
    where: {
      kitchenStatus: { in: ["SENT", "COOKING", "READY"] },
      sentAt: { gte: since },
      tableOrder: { status: { not: "CANCELLED" }, ...(current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {}) },
    },
    orderBy: [{ sentAt: "asc" }, { createdAt: "asc" }],
    take: 500,
    select: { id: true, productId: true, productName: true, unitName: true, quantity: true, options: true, note: true, kitchenStatus: true, source: true, sentAt: true, readyAt: true, tableOrder: { select: { id: true, code: true, table: { select: { name: true } } } } },
  });
  const menu = await menuForSoldOut(prisma);
  return (
    <KitchenClient
      canWrite={hasPermission(user, "orders:write")}
      menu={menu}
      items={items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
        unitName: item.unitName,
        quantity: item.quantity,
        note: [item.options, item.note].filter(Boolean).join(" · ") || null,
        status: item.kitchenStatus,
        source: item.source,
        sentAt: (item.sentAt || since).toISOString(),
        readyAt: item.readyAt?.toISOString() || null,
        tabId: item.tableOrder.id,
        tabCode: item.tableOrder.code,
        tableName: item.tableOrder.table.name,
      }))}
    />
  );
}
