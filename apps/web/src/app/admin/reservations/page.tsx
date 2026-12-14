import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { remindUpcomingReservations } from "@/server/services/reservation-service";
import { ReservationsClient } from "./ReservationsClient";

export const dynamic = "force-dynamic";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** Lễ tân: đặt bàn theo ngày. */
export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireAdminPageUser("orders:read", "/admin/reservations");
  await requireAdminPageFeature("reservations");
  const params = await searchParams;
  const today = vnTodayIso();
  const date = isoDate.test(params.date || "") ? params.date! : today;
  const start = vnDateFromIso(date);
  const end = new Date(start.getTime() + 24 * 3_600_000);
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  await remindUpcomingReservations(prisma);
  const [rows, tables, upcoming] = await Promise.all([
    prisma.reservation.findMany({
      where: { arriveAt: { gte: start, lt: end }, ...branchWhere },
      orderBy: { arriveAt: "asc" },
      take: 500,
      include: { tables: { select: { id: true, name: true } } },
    }),
    prisma.diningTable.findMany({
      where: { status: "ACTIVE", ...branchWhere },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, seats: true, area: { select: { name: true } }, tabs: { where: { status: "OPEN" }, take: 1, select: { id: true } } },
    }),
    prisma.reservation.count({ where: { status: { in: ["PENDING", "CONFIRMED"] }, arriveAt: { gte: new Date() }, ...branchWhere } }),
  ]);
  const tabIds = rows.filter((row) => row.depositStatus === "HELD" && row.tableOrderId).map((row) => row.tableOrderId as string);
  const openTabs = new Set(tabIds.length ? (await prisma.tableOrder.findMany({ where: { id: { in: tabIds }, status: "OPEN" }, select: { id: true } })).map((tab) => tab.id) : []);
  return (
    <ReservationsClient
      canWrite={hasPermission(user, "orders:write")}
      date={date}
      today={today}
      upcoming={upcoming}
      tables={tables.map((table) => ({ id: table.id, name: table.name, seats: table.seats, area: table.area?.name || null, busy: table.tabs.length > 0 }))}
      rows={rows.map((row) => ({
        id: row.id,
        code: row.code,
        customerName: row.customerName,
        phone: row.phone,
        customerId: row.customerId,
        guests: row.guests,
        arriveAt: row.arriveAt.toISOString(),
        durationMin: row.durationMin,
        note: row.note,
        status: row.status,
        cancelReason: row.cancelReason,
        tables: row.tables,
        deposit: Number(row.depositAmount),
        depositFund: row.depositFund,
        depositStatus: row.depositStatus,
        tabOpen: Boolean(row.tableOrderId && openTabs.has(row.tableOrderId)),
      }))}
    />
  );
}
