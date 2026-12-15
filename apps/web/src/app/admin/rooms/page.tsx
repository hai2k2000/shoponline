import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { RoomsClient } from "./RoomsClient";

export const dynamic = "force-dynamic";

export default async function RoomsPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/rooms");
  await requireAdminPageFeature("rooms");
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  const [buildings, types, rooms, books, assetCounts] = await Promise.all([
    prisma.roomBuilding.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, address: true, phone: true, note: true, sortOrder: true } }),
    prisma.roomType.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: { name: "asc" } }),
    prisma.room.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ building: { sortOrder: "asc" } }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, roomTypeId: true, buildingId: true, area: true, sortOrder: true, note: true, cleanStatus: true } }),
    prisma.roomPriceBook.findMany({ where: { status: { in: ["ACTIVE", "HIDDEN"] }, ...branchWhere }, orderBy: [{ priority: "desc" }, { createdAt: "asc" }], include: { items: true } }),
    prisma.roomAsset.groupBy({ by: ["roomId", "condition"], where: { status: "ACTIVE", roomId: { not: null } }, _count: { _all: true } }),
  ]);
  const assetsOf = (roomId: string, broken: boolean) => assetCounts.filter((row) => row.roomId === roomId && (!broken || row.condition !== "GOOD")).reduce((sum, row) => sum + row._count._all, 0);
  const vnDate = (value: Date | null) => (value ? new Date(value.getTime() + 7 * 3_600_000).toISOString().slice(0, 10) : null);
  const roomCount = new Map<string, number>();
  const buildingRooms = new Map<string, number>();
  for (const room of rooms) {
    roomCount.set(room.roomTypeId, (roomCount.get(room.roomTypeId) || 0) + 1);
    if (room.buildingId) buildingRooms.set(room.buildingId, (buildingRooms.get(room.buildingId) || 0) + 1);
  }
  return (
    <RoomsClient
      canWrite={hasPermission(user, "settings:write")}
      branchName={current?.name || null}
      buildings={buildings.map((building) => ({ ...building, rooms: buildingRooms.get(building.id) || 0 }))}
      types={types.map((type) => ({
        id: type.id, code: type.code, name: type.name, buildingId: type.buildingId,
        standardAdults: type.standardAdults, standardChildren: type.standardChildren, maxAdults: type.maxAdults, maxChildren: type.maxChildren,
        priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour),
        extraHourPrice: Number(type.extraHourPrice), extraAdultPrice: Number(type.extraAdultPrice), extraChildPrice: Number(type.extraChildPrice),
        amenities: type.amenities, description: type.description, rooms: roomCount.get(type.id) || 0,
      }))}
      rooms={rooms.map((room) => ({ ...room, assets: assetsOf(room.id, false), brokenAssets: assetsOf(room.id, true) }))}
      books={books.map((book) => ({
        id: book.id, name: book.name, active: book.status === "ACTIVE", priority: book.priority,
        weekdays: book.weekdays ? book.weekdays.split(",").map(Number) : [],
        startDate: vnDate(book.startDate), endDate: vnDate(book.endDate),
        items: book.items.map((item) => ({ roomTypeId: item.roomTypeId, priceNight: item.priceNight == null ? null : Number(item.priceNight), priceSession: item.priceSession == null ? null : Number(item.priceSession), priceHour: item.priceHour == null ? null : Number(item.priceHour) })),
      }))}
    />
  );
}
