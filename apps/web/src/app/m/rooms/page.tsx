import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { BuildingPicker } from "../BuildingPicker";
import { mobileContext } from "../context";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 3_600_000;
const hm = (date: Date) => new Date(date.getTime() + 7 * 3_600_000).toISOString().slice(11, 16);

/** Sơ đồ phòng trên điện thoại: theo tòa rồi tầng; bấm phòng để nhận khách, nhận phòng, thêm dịch vụ, trả phòng. */
export default async function MobileRoomsPage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  const { buildings, building, roomWhere } = await mobileContext("/m/rooms", b);
  const end = new Date(vnDateFromIso(vnTodayIso()).getTime() + DAY_MS);
  const rooms = await prisma.room.findMany({
    where: roomWhere,
    orderBy: [{ building: { sortOrder: "asc" } }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true, name: true, area: true, cleanStatus: true, building: { select: { name: true } }, roomType: { select: { name: true } },
      bookings: { where: { OR: [{ status: "CHECKED_IN" }, { status: "BOOKED", checkInAt: { lt: end } }] }, orderBy: [{ status: "asc" }, { checkInAt: "asc" }], select: { status: true, customerName: true, checkInAt: true, checkOutAt: true } },
      _count: { select: { assets: { where: { status: "ACTIVE", condition: { not: "GOOD" } } } } },
    },
  });
  const groups = new Map<string, typeof rooms>();
  for (const room of rooms) {
    const key = [room.building?.name, room.area].filter(Boolean).join(" · ") || "Chưa có khu";
    groups.set(key, [...(groups.get(key) || []), room]);
  }
  const suffix = building ? `?b=${building}` : "";
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold">Phòng</h1>
      <BuildingPicker buildings={buildings} value={building} />
      {!rooms.length ? <p className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-sm text-slate-500">Chưa có phòng.</p> : null}
      {[...groups].map(([label, list]) => (
        <section key={label} className="grid gap-2">
          <h2 className="text-sm font-bold text-slate-700">{label} ({list.length})</h2>
          <div className="grid grid-cols-2 gap-2">
            {list.map((room) => {
              const staying = room.bookings.find((row) => row.status === "CHECKED_IN");
              const arriving = !staying ? room.bookings.find((row) => row.status === "BOOKED") : undefined;
              const tone = staying ? "border-emerald-300 bg-emerald-50" : arriving ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white";
              return (
                <Link key={room.id} href={`/m/rooms/${room.id}${suffix}`} className={`grid min-h-28 content-start gap-1 rounded-xl border p-3 ${tone}`}>
                  <span className="flex items-center justify-between gap-1"><strong>{room.name}</strong>{room.cleanStatus === "DIRTY" ? <span className="rounded-full bg-red-100 px-2 text-[11px] font-semibold text-red-700">Chưa dọn</span> : null}</span>
                  <span className="truncate text-xs text-slate-500">{room.roomType.name}</span>
                  {staying ? <span className="text-xs"><b className="block truncate">{staying.customerName}</b>Đang ở · trả {hm(staying.checkOutAt)}</span>
                    : arriving ? <span className="text-xs"><b className="block truncate">{arriving.customerName}</b>Sắp nhận {hm(arriving.checkInAt)}</span>
                    : <span className="text-xs font-semibold text-slate-600">Trống</span>}
                  {room._count.assets ? <span className="text-[11px] font-semibold text-amber-700">{room._count.assets} tài sản hỏng</span> : null}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
