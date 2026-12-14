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
  const [types, rooms] = await Promise.all([
    prisma.roomType.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: { name: "asc" } }),
    prisma.room.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ area: "asc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, roomTypeId: true, area: true, sortOrder: true, note: true, cleanStatus: true } }),
  ]);
  const roomCount = new Map<string, number>();
  for (const room of rooms) roomCount.set(room.roomTypeId, (roomCount.get(room.roomTypeId) || 0) + 1);
  return (
    <RoomsClient
      canWrite={hasPermission(user, "settings:write")}
      branchName={current?.name || null}
      types={types.map((type) => ({
        id: type.id, code: type.code, name: type.name,
        standardAdults: type.standardAdults, standardChildren: type.standardChildren, maxAdults: type.maxAdults, maxChildren: type.maxChildren,
        priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour),
        extraHourPrice: Number(type.extraHourPrice), extraAdultPrice: Number(type.extraAdultPrice), extraChildPrice: Number(type.extraChildPrice),
        amenities: type.amenities, description: type.description, rooms: roomCount.get(type.id) || 0,
      }))}
      rooms={rooms}
    />
  );
}
