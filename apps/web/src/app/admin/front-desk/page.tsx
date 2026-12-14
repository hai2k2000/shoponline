import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { ACTIVE_BOOKING, BOOKING_CHANNELS, roomRates } from "@/server/services/room-booking-service";
import { FrontDeskClient } from "./FrontDeskClient";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 3_600_000;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const VIEWS = ["map", "list", "calendar"] as const;

/** Lễ tân homestay: sơ đồ phòng, danh sách đặt phòng, lịch phòng theo tuần. */
export default async function FrontDeskPage({ searchParams }: { searchParams: Promise<{ view?: string; from?: string; b?: string }> }) {
  const user = await requireAdminPageUser("orders:read", "/admin/front-desk");
  await requireAdminPageFeature("rooms");
  const params = await searchParams;
  const today = vnTodayIso();
  const from = isoDate.test(params.from || "") ? params.from! : today;
  const view = VIEWS.find((value) => value === params.view) || "map";
  const start = vnDateFromIso(from);
  const end = new Date(start.getTime() + 7 * DAY_MS);
  const todayStart = vnDateFromIso(today);
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  const [broken, buildings, types, rooms, bookings, products, rates] = await Promise.all([
    prisma.roomAsset.groupBy({ by: ["roomId"], where: { status: "ACTIVE", condition: { not: "GOOD" }, roomId: { not: null } }, _count: { _all: true } }),
    prisma.roomBuilding.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, address: true } }),
    prisma.roomType.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: { name: "asc" } }),
    prisma.room.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ building: { sortOrder: "asc" } }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, area: true, roomTypeId: true, buildingId: true, cleanStatus: true } }),
    prisma.roomBooking.findMany({
      where: {
        ...branchWhere,
        OR: [
          { checkInAt: { lt: end }, checkOutAt: { gt: start } },
          // Today's map always needs the bookings that are still holding a room.
          { status: { in: [...ACTIVE_BOOKING] }, checkInAt: { lt: new Date(todayStart.getTime() + DAY_MS) } },
        ],
      },
      orderBy: { checkInAt: "asc" },
      take: 1000,
      include: { items: { orderBy: { createdAt: "asc" }, select: { id: true, productName: true, unitName: true, quantity: true, price: true } } },
    }),
    prisma.product.findMany({
      where: { status: { in: ["ACTIVE", "HIDDEN"] }, parentId: null, variants: { none: {} }, NOT: { sku: { startsWith: "ROOM-" } } },
      orderBy: { name: "asc" },
      take: 2000,
      select: { id: true, name: true, sku: true, unit: true, salePrice: true, promotionPrice: true, units: { orderBy: { conversion: "asc" }, select: { id: true, name: true, salePrice: true } } },
    }),
    roomRates(prisma),
  ]);
  const building = buildings.some((item) => item.id === params.b) ? params.b! : "";
  return (
    <FrontDeskClient
      buildings={buildings}
      building={building}
      canWrite={hasPermission(user, "orders:write")}
      view={view}
      from={from}
      today={today}
      channels={[...BOOKING_CHANNELS]}
      types={types.map((type) => ({
        id: type.id, name: type.name, buildingId: type.buildingId, maxAdults: type.maxAdults, maxChildren: type.maxChildren,
        standardAdults: type.standardAdults, standardChildren: type.standardChildren,
        priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour),
        extraAdultPrice: Number(type.extraAdultPrice), extraChildPrice: Number(type.extraChildPrice), extraHourPrice: Number(type.extraHourPrice),
        rates: rates.filter((rate) => rate.roomTypeId === type.id),
      }))}
      products={products.map((product) => ({ id: product.id, name: product.name, sku: product.sku, unit: product.unit, price: Number(product.promotionPrice || product.salePrice), units: product.units.map((unit) => ({ id: unit.id, name: unit.name, price: Number(unit.salePrice) })) }))}
      rooms={rooms.map((room) => ({ ...room, brokenAssets: broken.find((row) => row.roomId === room.id)?._count._all ?? 0 }))}
      bookings={bookings.map((row) => ({
        id: row.id, code: row.code, customerName: row.customerName, phone: row.phone, channel: row.channel,
        roomTypeId: row.roomTypeId, roomId: row.roomId, stayType: row.stayType,
        checkInAt: row.checkInAt.toISOString(), checkOutAt: row.checkOutAt.toISOString(),
        adults: row.adults, children: row.children, estimatedAmount: Number(row.estimatedAmount), note: row.note,
        status: row.status, cancelReason: row.cancelReason,
        deposit: Number(row.depositAmount), depositStatus: row.depositStatus,
        checkedInAt: row.checkedInAt?.toISOString() || null, orderId: row.orderId,
        items: row.items.map((item) => ({ ...item, price: Number(item.price) })),
      }))}
    />
  );
}
