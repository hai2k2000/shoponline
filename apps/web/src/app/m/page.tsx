import Link from "next/link";
import { Phone } from "lucide-react";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { stayReport } from "@/server/services/room-report-service";
import { BuildingPicker } from "./BuildingPicker";
import { mobileContext } from "./context";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 3_600_000;
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const hm = (date: Date) => new Date(date.getTime() + 7 * 3_600_000).toISOString().slice(11, 16);

/** Hôm nay: phòng trống / đang ở, khách đến, khách đi, phòng chưa dọn, tài sản hỏng; quản lý thấy thêm doanh thu. */
export default async function MobileTodayPage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  const { user, branchWhere, buildings, building, roomWhere } = await mobileContext("/m", b);
  const start = vnDateFromIso(vnTodayIso());
  const end = new Date(start.getTime() + DAY_MS);
  // Đặt phòng thuộc tòa: theo phòng đã xếp, chưa xếp thì theo hạng phòng riêng của tòa.
  const inBuilding = building ? { OR: [{ room: { buildingId: building } }, { roomId: null, roomType: { buildingId: building } }] } : {};
  const scope = { AND: [branchWhere, inBuilding] };
  const select = { id: true, code: true, customerName: true, phone: true, checkInAt: true, checkOutAt: true, room: { select: { name: true } }, roomType: { select: { name: true } } };
  const [rooms, staying, arrivals, departures, broken, report] = await Promise.all([
    prisma.room.findMany({ where: roomWhere, select: { id: true, cleanStatus: true } }),
    prisma.roomBooking.findMany({ where: { ...scope, status: "CHECKED_IN" }, select: { roomId: true } }),
    prisma.roomBooking.findMany({ where: { ...scope, status: "BOOKED", checkInAt: { lt: end } }, orderBy: { checkInAt: "asc" }, select }),
    prisma.roomBooking.findMany({ where: { ...scope, status: "CHECKED_IN", checkOutAt: { lt: end } }, orderBy: { checkOutAt: "asc" }, select }),
    prisma.roomAsset.count({ where: { status: "ACTIVE", condition: { not: "GOOD" }, ...(building ? { buildingId: building } : {}) } }),
    canReadAdminPage(user.role, "reports:read") ? stayReport(prisma, { gte: start, lt: end }, null) : null,
  ]);
  const occupied = new Set(staying.map((row) => row.roomId));
  const tiles: Array<[string, number | string, string, string]> = [
    ["Phòng trống", rooms.filter((room) => !occupied.has(room.id)).length, "", "text-slate-900"],
    ["Đang ở", staying.length, "", "text-emerald-700"],
    ["Chưa dọn", rooms.filter((room) => room.cleanStatus === "DIRTY").length, `/m/housekeeping${building ? `?b=${building}` : ""}`, "text-red-700"],
    ["Tài sản hỏng", broken, `/m/assets${building ? `?b=${building}` : ""}`, "text-amber-700"],
  ];
  const list = (title: string, rows: typeof arrivals, at: "checkInAt" | "checkOutAt", empty: string) => (
    <section className="grid gap-2">
      <h2 className="text-sm font-bold text-slate-700">{title} ({rows.length})</h2>
      {rows.length ? rows.map((row) => (
        <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{row.customerName}</p>
            <p className="text-xs text-slate-500">{row.room?.name || `Chưa xếp phòng · ${row.roomType.name}`} · {hm(row[at])}{row[at] < start ? " (quá hạn)" : ""}</p>
          </div>
          {row.phone ? <a href={`tel:${row.phone}`} aria-label={`Gọi ${row.customerName}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700"><Phone className="size-5" /></a> : null}
        </div>
      )) : <p className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-sm text-slate-500">{empty}</p>}
    </section>
  );

  return (
    <div className="grid gap-4">
      <div>
        <p className="text-sm text-slate-500">Xin chào {user.name}</p>
        <h1 className="text-xl font-bold">Hôm nay</h1>
      </div>
      <BuildingPicker buildings={buildings} value={building} />
      <div className="grid grid-cols-2 gap-3">
        {tiles.map(([label, value, href, tone]) => {
          const body = <><p className="text-xs font-semibold text-slate-500">{label}</p><p className={`text-2xl font-bold ${tone}`}>{value}</p></>;
          return href ? <Link key={label} href={href} className="rounded-xl border border-slate-200 bg-white p-3">{body}</Link> : <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">{body}</div>;
        })}
      </div>
      {report ? (
        <section className="rounded-xl border border-teal-100 bg-teal-50 p-3">
          <p className="text-xs font-semibold text-teal-800">Doanh thu lưu trú hôm nay{building ? " (tất cả tòa)" : ""}</p>
          <p className="text-2xl font-bold text-teal-900">{money(report.revenue)} đ</p>
          <p className="text-xs text-teal-800">{report.stays} lượt trả phòng · công suất đêm nay {report.occupancy}%</p>
        </section>
      ) : null}
      {list("Khách đến", arrivals, "checkInAt", "Không còn khách chờ nhận phòng hôm nay.")}
      {list("Khách đi", departures, "checkOutAt", "Không có khách trả phòng hôm nay.")}
    </div>
  );
}
