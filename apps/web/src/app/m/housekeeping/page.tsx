import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { BuildingPicker } from "../BuildingPicker";
import { mobileContext } from "../context";
import { HousekeepingList } from "./HousekeepingList";

export const dynamic = "force-dynamic";

/** Buồng phòng: phòng chưa dọn theo tòa, bấm "Đã dọn". */
export default async function MobileHousekeepingPage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  const { user, buildings, building, roomWhere } = await mobileContext("/m/housekeeping", b);
  const rooms = await prisma.room.findMany({
    where: roomWhere,
    orderBy: [{ building: { sortOrder: "asc" } }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, area: true, cleanStatus: true, building: { select: { name: true } }, bookings: { where: { status: "CHECKED_IN" }, select: { id: true }, take: 1 } },
  });
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold">Dọn phòng</h1>
      <BuildingPicker buildings={buildings} value={building} />
      <HousekeepingList
        canWrite={hasPermission(user, "orders:write")}
        rooms={rooms.map((room) => ({ id: room.id, name: room.name, place: [room.building?.name, room.area].filter(Boolean).join(" · "), dirty: room.cleanStatus === "DIRTY", staying: room.bookings.length > 0 }))}
      />
    </div>
  );
}
