"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BedDouble, ChevronLeft, ChevronRight, DoorOpen, LogIn, Pencil, Plus, Printer, Sparkles, Trash2, Wallet, Wrench, XCircle } from "lucide-react";
import { EMPTY_SPLIT, SplitPaymentFields, splitSummary } from "@/components/admin/SplitPayment";
import { RoomDetailModal } from "@/components/admin/RoomDetailModal";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";
import { printHref } from "@/lib/print-templates";
import { checkoutCharge, estimateStay, rateOn, STAY_TYPE_LABELS, type RoomRate, type StayType } from "@/lib/room-pricing";

type RoomType = { id: string; name: string; buildingId: string | null; maxAdults: number; maxChildren: number; standardAdults: number; standardChildren: number; priceNight: number; priceSession: number; priceHour: number; extraAdultPrice: number; extraChildPrice: number; extraHourPrice: number; rates: RoomRate[] };
type Product = { id: string; name: string; sku: string; unit: string; price: number; units: { id: string; name: string; price: number }[] };
type StayItem = { id: string; productName: string; unitName: string; quantity: number; price: number };
type Room = { id: string; name: string; area: string | null; roomTypeId: string; buildingId: string | null; cleanStatus: "CLEAN" | "DIRTY"; brokenAssets: number };
type Building = { id: string; name: string; address: string | null };
type Booking = {
  id: string; code: string; customerName: string; phone: string | null; channel: string;
  roomTypeId: string; roomId: string | null; stayType: StayType; checkInAt: string; checkOutAt: string;
  adults: number; children: number; estimatedAmount: number; note: string | null;
  status: string; cancelReason: string | null; deposit: number; depositStatus: string;
  checkedInAt: string | null; orderId: string | null; items: StayItem[];
};
type Availability = { roomTypeId: string; name: string; total: number; taken: number; free: number; freeRooms: { id: string; name: string; area: string | null }[] };
type View = "map" | "list" | "calendar";

const DAY_MS = 24 * 3_600_000;
const STATUS_LABELS: Record<string, string> = { BOOKED: "Đã đặt", CHECKED_IN: "Đang ở", CHECKED_OUT: "Đã trả phòng", CANCELLED: "Đã hủy", NO_SHOW: "Khách không đến" };
const STATUS_TONES: Record<string, "blue" | "emerald" | "slate" | "red" | "amber"> = { BOOKED: "blue", CHECKED_IN: "emerald", CHECKED_OUT: "slate", CANCELLED: "red", NO_SHOW: "amber" };
const DEPOSIT_LABELS: Record<string, string> = { HELD: "Đang giữ cọc", APPLIED: "Đã trừ cọc", REFUNDED: "Đã hoàn cọc", FORFEITED: "Khách mất cọc" };
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
/** ISO instant -> "YYYY-MM-DDTHH:mm" giờ Việt Nam cho ô datetime-local. */
const localInput = (iso: string | number) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
const fromLocal = (value: string) => new Date(`${value}:00+07:00`);
const time = (iso: string) => {
  const local = localInput(iso);
  return `${local.slice(11, 16)} ${local.slice(8, 10)}/${local.slice(5, 7)}`;
};
const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const actionClass = "inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50";

async function postBooking(body: unknown) {
  const response = await fetch("/api/admin/room-bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return "Mất kết nối, vui lòng thử lại.";
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể lưu đặt phòng.";
}

export function FrontDeskClient({ view, from, today, canWrite, channels, buildings, building, types: allTypes, rooms: allRooms, bookings: allBookings, products }: { view: View; from: string; today: string; canWrite: boolean; channels: string[]; buildings: Building[]; building: string; types: RoomType[]; rooms: Room[]; bookings: Booking[]; products: Product[] }) {
  const router = useRouter();
  /** Lọc theo tòa: phòng của tòa, hạng phòng dùng chung hoặc riêng của tòa; đặt phòng chưa xếp phòng theo hạng phòng. */
  const allTypeById = new Map(allTypes.map((type) => [type.id, type]));
  const allRoomById = new Map(allRooms.map((room) => [room.id, room]));
  const rooms = building ? allRooms.filter((room) => room.buildingId === building) : allRooms;
  const types = building ? allTypes.filter((type) => !type.buildingId || type.buildingId === building) : allTypes;
  const bookings = building ? allBookings.filter((row) => (row.roomId ? allRoomById.get(row.roomId)?.buildingId === building : (allTypeById.get(row.roomTypeId)?.buildingId ?? building) === building)) : allBookings;
  const buildingName = new Map(buildings.map((item) => [item.id, item.name]));
  const [viewingRoom, setViewingRoom] = useState<Room | null>(null);
  const [editing, setEditing] = useState<{ booking: Booking | null; roomId: string | null } | null>(null);
  const [depositFor, setDepositFor] = useState<Booking | null>(null);
  const [closing, setClosing] = useState<Booking | null>(null);
  const [stayId, setStayId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const stay = stayId ? bookings.find((row) => row.id === stayId) || null : null;
  /** Phòng đang ở mở cửa sổ trả phòng, còn lại mở form đặt phòng. */
  const open = (booking: Booking) => (booking.status === "CHECKED_IN" ? setStayId(booking.id) : setEditing({ booking, roomId: null }));
  async function markClean(room: Room) {
    setError("");
    const failure = await postBooking({ action: "setClean", roomId: room.id, clean: true });
    if (failure) setError(failure);
    else router.refresh();
  }
  const [now] = useState(() => Date.now());
  const typeById = allTypeById;
  const roomById = allRoomById;
  const active = bookings.filter((row) => row.status === "BOOKED" || row.status === "CHECKED_IN");
  const todayEnd = Date.parse(`${shiftDate(today, 1)}T00:00:00+07:00`);
  /** Đặt phòng đang giữ phòng ở thời điểm hiện tại hoặc sẽ nhận trong hôm nay. */
  const roomNow = (roomId: string) => active.filter((row) => row.roomId === roomId && Date.parse(row.checkInAt) < todayEnd && Date.parse(row.checkOutAt) > now).sort((a, b) => a.checkInAt.localeCompare(b.checkInAt))[0];
  const counts = {
    free: rooms.filter((room) => !roomNow(room.id)).length,
    arriving: active.filter((row) => row.status === "BOOKED" && Date.parse(row.checkInAt) < todayEnd && Date.parse(row.checkOutAt) > now).length,
    staying: active.filter((row) => row.status === "CHECKED_IN").length,
    unassigned: active.filter((row) => !row.roomId && Date.parse(row.checkOutAt) > now).length,
    dirty: rooms.filter((room) => room.cleanStatus === "DIRTY").length,
    broken: rooms.filter((room) => room.brokenAssets > 0).length,
  };
  const href = (next: View, start = from, place = building) => `/admin/front-desk?view=${next}${start !== today ? `&from=${start}` : ""}${place ? `&b=${place}` : ""}`;
  const viewClass = (value: View) => `inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold transition-colors ${view === value ? "bg-slate-900 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-50 hover:text-slate-950"}`;
  const refresh = () => router.refresh();

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Bán hàng / Lễ tân"
        title="Lễ tân"
        description="Sơ đồ phòng, danh sách đặt phòng và lịch phòng theo tuần."
        action={canWrite && types.length ? <Button onClick={() => setEditing({ booking: null, roomId: null })}><Plus className="mr-2 size-4" />Đặt phòng</Button> : null}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href("map")} className={viewClass("map")}>Sơ đồ</Link>
        <Link href={href("list")} className={viewClass("list")}>Danh sách</Link>
        <Link href={href("calendar")} className={viewClass("calendar")}>Lịch</Link>
        {buildings.length ? (
          <select aria-label="Tòa nhà" className={`${inputClass} w-auto min-w-44`} value={building} onChange={(event) => router.push(href(view, from, event.target.value))}>
            <option value="">Tất cả tòa nhà</option>
            {buildings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        ) : null}
        <span className="ml-auto flex flex-wrap gap-2 text-xs font-semibold">
          <StatusBadge tone="slate">Đang trống {counts.free}</StatusBadge>
          <StatusBadge tone="blue">Sắp nhận {counts.arriving}</StatusBadge>
          <StatusBadge tone="emerald">Đang ở {counts.staying}</StatusBadge>
          <StatusBadge tone="amber">Chưa xếp phòng {counts.unassigned}</StatusBadge>
          <StatusBadge tone="red">Chưa dọn {counts.dirty}</StatusBadge>
          {counts.broken ? <Link href="/admin/rooms"><StatusBadge tone="red">Phòng có tài sản hỏng {counts.broken}</StatusBadge></Link> : null}
        </span>
      </div>
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      {!rooms.length ? (
        <DataPanel><EmptyState title="Chưa có phòng" description="Tạo hạng phòng và phòng ở trang Phòng lưu trú trước khi nhận đặt phòng." /></DataPanel>
      ) : view === "map" ? (
        <MapView rooms={rooms} buildingName={buildingName} typeById={typeById} roomNow={roomNow} now={now} canWrite={canWrite} onClean={(room) => void markClean(room)} onOpen={(room, booking) => (canWrite ? (booking ? open(booking) : setEditing({ booking: null, roomId: room.id })) : setViewingRoom(room))} onDetail={setViewingRoom} />
      ) : view === "list" ? (
        <ListView bookings={bookings} from={from} typeById={typeById} roomById={roomById} canWrite={canWrite} onEdit={open} onDeposit={setDepositFor} onClose={setClosing} />
      ) : (
        <CalendarView from={from} today={today} rooms={rooms} buildingName={buildingName} bookings={active.concat(bookings.filter((row) => row.status === "CHECKED_OUT"))} typeById={typeById} href={(start) => href("calendar", start)} onOpen={(booking) => canWrite && open(booking)} />
      )}
      {editing ? <BookingModal booking={editing.booking} presetRoomId={editing.roomId} types={types} rooms={rooms} buildingName={buildingName} channels={channels} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} onDeposit={(booking) => { setEditing(null); setDepositFor(booking); }} onCancel={(booking) => { setEditing(null); setClosing(booking); }} onCheckedIn={(id) => { setEditing(null); setStayId(id); refresh(); }} /> : null}
      {stay ? <StayModal booking={stay} type={typeById.get(stay.roomTypeId)} room={stay.roomId ? roomById.get(stay.roomId) : undefined} products={products} onClose={() => setStayId(null)} onChanged={refresh} /> : null}
      {depositFor ? <DepositModal booking={depositFor} onClose={() => setDepositFor(null)} onSaved={() => { setDepositFor(null); refresh(); }} /> : null}
      {closing ? <CloseModal booking={closing} onClose={() => setClosing(null)} onSaved={() => { setClosing(null); refresh(); }} /> : null}
      {viewingRoom ? <RoomDetailModal roomId={viewingRoom.id} title={viewingRoom.name} onClose={() => setViewingRoom(null)} /> : null}
    </AdminPage>
  );
}

function MapView({ rooms, buildingName, typeById, roomNow, now, canWrite, onOpen, onClean, onDetail }: { rooms: Room[]; buildingName: Map<string, string>; typeById: Map<string, RoomType>; roomNow: (roomId: string) => Booking | undefined; now: number; canWrite: boolean; onOpen: (room: Room, booking: Booking | undefined) => void; onClean: (room: Room) => void; onDetail: (room: Room) => void }) {
  // Nhóm theo tòa rồi tầng / khu; phòng đã sắp theo tòa ở máy chủ.
  const label = (room: Room) => [room.buildingId ? buildingName.get(room.buildingId) : null, room.area].filter(Boolean).join(" · ") || "Chưa có khu";
  const areas = [...new Set(rooms.map(label))];
  return (
    <div className="grid grid-cols-1 gap-5">
      {areas.map((area) => {
        const inArea = rooms.filter((room) => label(room) === area);
        return (
          <section key={area} className="grid grid-cols-1 gap-3">
            <h2 className="text-sm font-bold text-slate-700">{area} ({inArea.length})</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {inArea.map((room) => {
                const type = typeById.get(room.roomTypeId);
                const booking = roomNow(room.id);
                const holding = booking && Date.parse(booking.checkInAt) <= now;
                const tone = booking?.status === "CHECKED_IN" ? "border-emerald-300 bg-emerald-50" : holding ? "border-amber-300 bg-amber-50" : booking ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white";
                return (
                  <div key={room.id} className={`grid min-h-32 content-start gap-2 rounded-lg border p-4 text-sm ${tone}`}>
                  <button type="button" onClick={() => onOpen(room, booking)} className="grid gap-1 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <strong className="text-base">{room.name}</strong>
                      {room.cleanStatus === "CLEAN" ? <StatusBadge tone="emerald">Sạch</StatusBadge> : <StatusBadge tone="red">Chưa dọn</StatusBadge>}
                    </span>
                    <span className="text-slate-600">{type?.name}</span>
                    {room.brokenAssets ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"><Wrench className="size-3.5" />{room.brokenAssets} tài sản hỏng / đang sửa</span> : null}
                    {booking ? (
                      <span className="grid gap-0.5">
                        <span className="font-semibold">{booking.customerName}</span>
                        <span className="text-xs text-slate-600">{booking.status === "CHECKED_IN" ? "Đang ở" : holding ? "Quá giờ nhận" : "Sắp nhận"} · {time(booking.checkInAt)} → {time(booking.checkOutAt)}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">{type ? `${money(type.priceHour)}/giờ · ${money(type.priceNight)}/đêm` : ""}</span>
                    )}
                  </button>
                  <button type="button" onClick={() => onDetail(room)} className="cursor-pointer justify-self-start text-xs font-semibold text-teal-700 hover:underline">Xem chi tiết phòng</button>
                  {canWrite && room.cleanStatus === "DIRTY" && booking?.status !== "CHECKED_IN" ? <button type="button" onClick={() => onClean(room)} className={`${actionClass} justify-self-start`}><Sparkles className="size-4" />Đã dọn</button> : null}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ListView({ bookings, from, typeById, roomById, canWrite, onEdit, onDeposit, onClose }: { bookings: Booking[]; from: string; typeById: Map<string, RoomType>; roomById: Map<string, Room>; canWrite: boolean; onEdit: (booking: Booking) => void; onDeposit: (booking: Booking) => void; onClose: (booking: Booking) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("active");
  const term = query.trim().toLowerCase();
  const rows = bookings.filter((row) => (status === "all" || (status === "active" ? row.status === "BOOKED" || row.status === "CHECKED_IN" : status === "unassigned" ? row.status === "BOOKED" && !row.roomId : row.status === status)) && (!term || [row.code, row.customerName, row.phone, row.channel].some((value) => (value || "").toLowerCase().includes(term))));
  return (
    <>
      <FilterBar resultText={`${rows.length} đặt phòng từ ${from.slice(8, 10)}/${from.slice(5, 7)}`}>
        <SearchField value={query} onChange={setQuery} placeholder="Mã đặt phòng, khách, số điện thoại" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}>
          <option value="active">Còn hiệu lực</option>
          <option value="unassigned">Chưa xếp phòng</option>
          {Object.entries(STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          <option value="all">Tất cả</option>
        </SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[1080px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã đặt phòng</th>
              <th className="px-4 py-3 font-semibold">Khách</th>
              <th className="px-4 py-3 font-semibold">Phòng</th>
              <th className="px-4 py-3 font-semibold">Nhận → Trả</th>
              <th className="px-4 py-3 text-right font-semibold">Dự kiến</th>
              <th className="px-4 py-3 text-right font-semibold">Cọc</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong>{row.code}</strong><p className="text-xs text-slate-500">{row.channel}</p></td>
                <td className="px-4 py-3"><strong>{row.customerName}</strong><p className="text-xs text-slate-500">{row.phone} · {row.adults} lớn{row.children ? `, ${row.children} trẻ` : ""}</p></td>
                <td className="px-4 py-3">{row.roomId ? roomById.get(row.roomId)?.name || "—" : <StatusBadge tone="amber">Chưa xếp phòng</StatusBadge>}<p className="text-xs text-slate-500">{typeById.get(row.roomTypeId)?.name}</p></td>
                <td className="whitespace-nowrap px-4 py-3">{time(row.checkInAt)} → {time(row.checkOutAt)}<p className="text-xs text-slate-500">{STAY_TYPE_LABELS[row.stayType]}</p></td>
                <td className="px-4 py-3 text-right">{money(row.estimatedAmount)}</td>
                <td className="px-4 py-3 text-right">{row.deposit ? money(row.deposit) : "—"}{DEPOSIT_LABELS[row.depositStatus] ? <p className="text-xs text-slate-500">{DEPOSIT_LABELS[row.depositStatus]}</p> : null}</td>
                <td className="px-4 py-3"><StatusBadge tone={STATUS_TONES[row.status] || "slate"}>{STATUS_LABELS[row.status] || row.status}</StatusBadge>{row.cancelReason ? <p className="text-xs text-slate-500">{row.cancelReason}</p> : null}</td>
                <td className="px-4 py-3">
                  {canWrite && row.status === "CHECKED_IN" ? (
                    <div className="flex justify-end gap-2"><button type="button" className={actionClass} onClick={() => onEdit(row)}><DoorOpen className="size-4" />Dịch vụ, trả phòng</button></div>
                  ) : null}
                  {row.orderId ? <div className="flex justify-end"><button type="button" className={actionClass} onClick={() => window.open(printHref("ORDER", row.orderId!), "_blank", "noopener")}><Printer className="size-4" />Hóa đơn</button></div> : null}
                  {canWrite && row.status === "BOOKED" ? (
                    <div className="flex justify-end gap-2">
                      <button type="button" className={actionClass} onClick={() => onEdit(row)}><Pencil className="size-4" />Sửa, nhận phòng</button>
                      {row.depositStatus === "NONE" ? <button type="button" className={actionClass} onClick={() => onDeposit(row)}><Wallet className="size-4" />Thu cọc</button> : null}
                      <button type="button" className={`${actionClass} border-red-200 text-red-700 hover:bg-red-50`} onClick={() => onClose(row)}><XCircle className="size-4" />Hủy</button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? <EmptyState title="Không có đặt phòng" description="Chưa có đặt phòng phù hợp bộ lọc trong khoảng ngày này." /> : null}
      </DataPanel>
    </>
  );
}

function CalendarView({ from, today, rooms, buildingName, bookings, typeById, href, onOpen }: { from: string; today: string; rooms: Room[]; buildingName: Map<string, string>; bookings: Booking[]; typeById: Map<string, RoomType>; href: (start: string) => string; onOpen: (booking: Booking) => void }) {
  const start = Date.parse(`${from}T00:00:00+07:00`);
  const end = start + 7 * DAY_MS;
  const days = Array.from({ length: 7 }, (_, index) => shiftDate(from, index));
  const inWeek = bookings.filter((row) => Date.parse(row.checkInAt) < end && Date.parse(row.checkOutAt) > start);
  const unassigned = inWeek.filter((row) => !row.roomId);
  const bar = (row: Booking) => {
    const left = Math.max(0, (Date.parse(row.checkInAt) - start) / (end - start));
    const right = Math.min(1, (Date.parse(row.checkOutAt) - start) / (end - start));
    const tone = row.status === "CHECKED_IN" ? "bg-emerald-200 text-emerald-900" : row.status === "CHECKED_OUT" ? "bg-slate-200 text-slate-700" : "bg-blue-200 text-blue-900";
    return (
      <button key={row.id} type="button" onClick={() => onOpen(row)} title={`${row.code} · ${row.customerName} · ${time(row.checkInAt)} → ${time(row.checkOutAt)}`} className={`absolute top-1 bottom-1 overflow-hidden truncate rounded px-2 text-left text-xs font-semibold ${tone}`} style={{ left: `${left * 100}%`, width: `${Math.max(2, (right - left) * 100)}%` }}>
        {row.customerName}
      </button>
    );
  };
  const line = (label: string, sub: string | null, rows: Booking[], key: string) => (
    <div key={key} className="grid grid-cols-[9rem_1fr] border-t border-slate-100">
      <div className="px-3 py-2 text-sm"><strong>{label}</strong>{sub ? <p className="text-xs text-slate-500">{sub}</p> : null}</div>
      <div className="relative min-h-11">
        <div className="absolute inset-0 grid grid-cols-7">{days.map((day) => <span key={day} className="border-l border-slate-100" />)}</div>
        {rows.map(bar)}
      </div>
    </div>
  );
  return (
    <DataPanel>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
        <Link href={href(shiftDate(from, -7))} className={actionClass}><ChevronLeft className="size-4" />Tuần trước</Link>
        <Link href={href(today)} className={actionClass}>Hôm nay</Link>
        <Link href={href(shiftDate(from, 7))} className={actionClass}>Tuần sau<ChevronRight className="size-4" /></Link>
        <span className="ml-auto font-semibold">{days[0].slice(8, 10)}/{days[0].slice(5, 7)} – {days[6].slice(8, 10)}/{days[6].slice(5, 7)}/{days[6].slice(0, 4)}</span>
      </div>
      <div className="min-w-[900px]">
        <div className="grid grid-cols-[9rem_1fr] bg-slate-100 text-xs font-semibold text-slate-600">
          <span className="px-3 py-2">Phòng</span>
          <div className="grid grid-cols-7">{days.map((day) => <span key={day} className={`border-l border-slate-200 px-2 py-2 text-center ${day === today ? "text-teal-700" : ""}`}>{WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]} {day.slice(8, 10)}/{day.slice(5, 7)}</span>)}</div>
        </div>
        {unassigned.length ? line("Chưa xếp phòng", `${unassigned.length} đặt phòng`, unassigned, "unassigned") : null}
        {rooms.map((room) => line(room.name, [typeById.get(room.roomTypeId)?.name, room.buildingId ? buildingName.get(room.buildingId) : null].filter(Boolean).join(" · ") || null, inWeek.filter((row) => row.roomId === room.id), room.id))}
      </div>
    </DataPanel>
  );
}

function defaultTimes(stayType: StayType) {
  const now = Date.now();
  const todayLocal = localInput(now).slice(0, 10);
  if (stayType === "NIGHT") return { checkIn: `${todayLocal}T14:00`, checkOut: `${shiftDate(todayLocal, 1)}T12:00` };
  const startAt = Math.ceil(now / 1_800_000) * 1_800_000;
  return { checkIn: localInput(startAt), checkOut: localInput(startAt + (stayType === "HOUR" ? 2 : 4) * 3_600_000) };
}

function BookingModal({ booking, presetRoomId, types, rooms, buildingName, channels, onClose, onSaved, onDeposit, onCancel, onCheckedIn }: { booking: Booking | null; presetRoomId: string | null; types: RoomType[]; rooms: Room[]; buildingName: Map<string, string>; channels: string[]; onClose: () => void; onSaved: () => void; onDeposit: (booking: Booking) => void; onCancel: (booking: Booking) => void; onCheckedIn: (id: string) => void }) {
  const presetRoom = presetRoomId ? rooms.find((room) => room.id === presetRoomId) : null;
  const editable = !booking || booking.status === "BOOKED";
  const [stayType, setStayType] = useState<StayType>(booking?.stayType || "NIGHT");
  const initial = booking ? { checkIn: localInput(booking.checkInAt), checkOut: localInput(booking.checkOutAt) } : defaultTimes("NIGHT");
  const [checkIn, setCheckIn] = useState(initial.checkIn);
  const [checkOut, setCheckOut] = useState(initial.checkOut);
  const [adults, setAdults] = useState(String(booking?.adults ?? 2));
  const [children, setChildren] = useState(String(booking?.children ?? 0));
  const [roomTypeId, setRoomTypeId] = useState(booking?.roomTypeId || presetRoom?.roomTypeId || "");
  const [roomId, setRoomId] = useState(booking?.roomId || presetRoom?.id || "");
  const [customerName, setCustomerName] = useState(booking?.customerName || "");
  const [phone, setPhone] = useState(booking?.phone || "");
  const [channel, setChannel] = useState(booking?.channel || channels[0]);
  const [note, setNote] = useState(booking?.note || "");
  const [deposit, setDeposit] = useState("");
  const [fund, setFund] = useState<"CASH" | "BANK">("CASH");
  const [availability, setAvailability] = useState<Availability[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const startAt = fromLocal(checkIn);
  const endAt = fromLocal(checkOut);
  const validRange = !Number.isNaN(startAt.getTime()) && !Number.isNaN(endAt.getTime()) && endAt > startAt;
  const rangeKey = validRange ? `${startAt.toISOString()}|${endAt.toISOString()}` : "";

  useEffect(() => {
    if (!rangeKey) return;
    let alive = true;
    const [fromIso, toIso] = rangeKey.split("|");
    const timer = setTimeout(() => {
      void fetch(`/api/admin/room-bookings/availability?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}${booking ? `&except=${booking.id}` : ""}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { types?: Availability[] } | null) => { if (alive) setAvailability(data?.types || []); })
        .catch(() => { if (alive) setAvailability([]); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [rangeKey, booking]);

  const type = types.find((item) => item.id === roomTypeId);
  const available = availability?.find((item) => item.roomTypeId === roomTypeId);
  const shownRoom = new Map(rooms.map((room) => [room.id, room]));
  const roomChoices = (available ? available.freeRooms.filter((room) => shownRoom.has(room.id)) : rooms.filter((room) => room.roomTypeId === roomTypeId)).map((room) => ({ ...room, area: [buildingName.get(shownRoom.get(room.id)?.buildingId || ""), room.area].filter(Boolean).join(" · ") || null }));
  const estimate = type && validRange ? estimateStay(type, stayType, startAt, endAt, Number(adults) || 0, Number(children) || 0) : null;

  function changeStayType(next: StayType) {
    setStayType(next);
    if (!booking) {
      const times = defaultTimes(next);
      setCheckIn(times.checkIn);
      setCheckOut(times.checkOut);
    }
  }

  async function save() {
    if (saving || !editable) return;
    if (!validRange) return setError("Giờ trả phòng phải sau giờ nhận phòng.");
    if (!roomTypeId) return setError("Chọn hạng phòng.");
    if (!customerName.trim() || !phone.trim()) return setError("Nhập tên và số điện thoại khách.");
    setSaving(true);
    setError("");
    const amount = Math.max(0, Math.round(Number(deposit) || 0));
    const failure = await postBooking({
      action: "save", id: booking?.id || null, customerName: customerName.trim(), phone: phone.trim(), channel,
      roomTypeId, roomId: roomId || null, stayType, checkInAt: startAt.toISOString(), checkOutAt: endAt.toISOString(),
      adults: Math.max(1, Number(adults) || 1), children: Math.max(0, Number(children) || 0), note: note.trim() || null,
      deposit: !booking && amount > 0 ? { amount, fund } : null,
    });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  async function doCheckIn() {
    if (saving || !booking) return;
    const changed = roomTypeId !== booking.roomTypeId || timesChanged();
    if (changed) return setError("Lưu thay đổi trước khi nhận phòng.");
    if (!roomId) return setError("Chọn phòng cho khách trước khi nhận phòng.");
    const room = rooms.find((item) => item.id === roomId);
    if (room?.cleanStatus === "DIRTY" && !confirm(`${room.name} chưa dọn. Vẫn nhận phòng?`)) return;
    setSaving(true);
    setError("");
    const failure = await postBooking({ action: "checkIn", id: booking.id, roomId });
    setSaving(false);
    if (failure) setError(failure);
    else onCheckedIn(booking.id);
  }
  function timesChanged() {
    return !!booking && (localInput(booking.checkInAt) !== checkIn || localInput(booking.checkOutAt) !== checkOut || booking.stayType !== stayType);
  }

  const stayClass = (value: StayType) => `min-h-9 rounded-lg px-3 text-sm font-semibold ${stayType === value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`;
  return (
    <ModalShell
      title={booking ? `Đặt phòng ${booking.code}` : "Đặt phòng"}
      onClose={onClose}
      width="max-w-3xl"
      footer={
        <>
          {booking && editable ? <Button variant="outline" onClick={() => onCancel(booking)}>Hủy đặt phòng</Button> : null}
          {booking && editable && booking.depositStatus === "NONE" ? <Button variant="outline" onClick={() => onDeposit(booking)}>Thu cọc</Button> : null}
          <Button variant="outline" onClick={onClose}>Đóng</Button>
          {editable ? <Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button> : null}
          {booking && editable ? <Button tone="emerald" onClick={() => void doCheckIn()} disabled={saving}><LogIn className="mr-2 size-4" />Nhận phòng</Button> : null}
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        {!editable ? <p className="rounded-md bg-slate-100 px-3 py-2">Đặt phòng {STATUS_LABELS[booking!.status]?.toLowerCase()}, không sửa được.</p> : null}
        <div className="flex flex-wrap gap-2">{(Object.keys(STAY_TYPE_LABELS) as StayType[]).map((value) => <button key={value} type="button" className={stayClass(value)} onClick={() => changeStayType(value)} disabled={!editable}>Theo {STAY_TYPE_LABELS[value].toLowerCase()}</button>)}</div>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Nhận phòng *"><input className={inputClass} type="datetime-local" value={checkIn} onChange={(event) => setCheckIn(event.target.value)} disabled={!editable} /></Field>
          <Field label="Trả phòng *"><input className={inputClass} type="datetime-local" value={checkOut} onChange={(event) => setCheckOut(event.target.value)} disabled={!editable} /></Field>
          <Field label="Người lớn"><input className={inputClass} type="number" min={1} max={50} value={adults} onChange={(event) => setAdults(event.target.value)} disabled={!editable} /></Field>
          <Field label="Trẻ em"><input className={inputClass} type="number" min={0} max={50} value={children} onChange={(event) => setChildren(event.target.value)} disabled={!editable} /></Field>
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2">Hạng phòng</th><th className="px-3 py-2 text-right">Giá</th><th className="px-3 py-2 text-right">Còn trống</th><th className="px-3 py-2" /></tr></thead>
            <tbody>
              {types.map((item) => {
                const info = availability?.find((row) => row.roomTypeId === item.id);
                const price = rateOn(item, stayType, checkIn.slice(0, 10));
                const full = info ? info.free < 1 : false;
                return (
                  <tr key={item.id} className={`border-t border-slate-100 ${roomTypeId === item.id ? "bg-teal-50" : ""}`}>
                    <td className="px-3 py-2"><strong>{item.name}</strong><p className="text-xs text-slate-500">Tối đa {item.maxAdults} lớn · {item.maxChildren} trẻ</p></td>
                    <td className="px-3 py-2 text-right">{money(price)}</td>
                    <td className={`px-3 py-2 text-right ${full ? "font-semibold text-red-600" : ""}`}>{info ? `${info.free} / ${info.total}` : "…"}</td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" disabled={!editable || (full && roomTypeId !== item.id)} onClick={() => { setRoomTypeId(item.id); setRoomId(""); }} className={`${actionClass} disabled:opacity-40`}>{roomTypeId === item.id ? "Đã chọn" : "Chọn"}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Phòng">
            <select className={inputClass} value={roomId} onChange={(event) => setRoomId(event.target.value)} disabled={!editable || !roomTypeId}>
              <option value="">Chưa xếp phòng</option>
              {roomChoices.map((room) => <option key={room.id} value={room.id}>{room.name}{room.area ? ` · ${room.area}` : ""}</option>)}
              {roomId && !roomChoices.some((room) => room.id === roomId) ? <option value={roomId}>{rooms.find((room) => room.id === roomId)?.name} (đang chọn)</option> : null}
            </select>
          </Field>
          <Field label="Kênh bán">
            <select className={inputClass} value={channel} onChange={(event) => setChannel(event.target.value)} disabled={!editable}>
              {[...new Set([...channels, channel])].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </Field>
          <Field label="Tên khách *"><input className={inputClass} value={customerName} maxLength={120} onChange={(event) => setCustomerName(event.target.value)} disabled={!editable} /></Field>
          <Field label="Số điện thoại *"><input className={inputClass} value={phone} maxLength={20} inputMode="tel" onChange={(event) => setPhone(event.target.value)} disabled={!editable} /></Field>
          <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} disabled={!editable} /></Field>
          {!booking ? (
            <>
              <Field label="Tiền cọc"><input className={inputClass} type="number" min={0} value={deposit} onChange={(event) => setDeposit(event.target.value)} placeholder="0" /></Field>
              <Field label="Hình thức cọc"><select className={inputClass} value={fund} onChange={(event) => setFund(event.target.value as "CASH" | "BANK")}><option value="CASH">Tiền mặt</option><option value="BANK">Chuyển khoản</option></select></Field>
            </>
          ) : booking.deposit ? <p className="rounded-md bg-slate-50 px-3 py-2 md:col-span-2">Cọc {money(booking.deposit)} · {DEPOSIT_LABELS[booking.depositStatus] || ""}</p> : null}
        </div>
        {estimate ? <p className="rounded-md bg-teal-50 px-3 py-2 font-semibold text-teal-900"><BedDouble className="mr-1 inline size-4" />Dự kiến: {estimate.priceText}{estimate.extra ? ` + phụ thu ${money(estimate.extra)}` : ""} = {money(estimate.total)}đ</p> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function DepositModal({ booking, onClose, onSaved }: { booking: Booking; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(String(Math.round(booking.estimatedAmount * 0.3 / 1000) * 1000 || ""));
  const [fund, setFund] = useState<"CASH" | "BANK">("CASH");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (saving) return;
    const value = Math.round(Number(amount) || 0);
    if (value <= 0) return setError("Tiền cọc phải lớn hơn 0.");
    setSaving(true);
    setError("");
    const failure = await postBooking({ action: "deposit", id: booking.id, amount: value, fund });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }
  return (
    <ModalShell title={`Thu cọc ${booking.code}`} onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Thu cọc"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <p>{booking.customerName} · dự kiến {money(booking.estimatedAmount)}đ. Phiếu thu sẽ vào sổ quỹ.</p>
        <Field label="Tiền cọc *"><input className={inputClass} type="number" min={1} value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
        <Field label="Hình thức"><select className={inputClass} value={fund} onChange={(event) => setFund(event.target.value as "CASH" | "BANK")}><option value="CASH">Tiền mặt</option><option value="BANK">Chuyển khoản</option></select></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function CloseModal({ booking, onClose, onSaved }: { booking: Booking; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<"cancel" | "noShow">("cancel");
  const [reason, setReason] = useState("");
  const [deposit, setDeposit] = useState<"REFUND" | "FORFEIT">("REFUND");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const held = booking.depositStatus === "HELD";
  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    const failure = await postBooking({ action: kind, id: booking.id, reason: reason.trim() || null, deposit: held ? deposit : null });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }
  return (
    <ModalShell title={`Hủy đặt phòng ${booking.code}`} onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={onClose}>Đóng</Button><Button tone="red" onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Xác nhận"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <p>{booking.customerName} · {time(booking.checkInAt)} → {time(booking.checkOutAt)}. Phòng sẽ được trả lại để nhận khách khác.</p>
        <Field label="Lý do"><select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as "cancel" | "noShow")}><option value="cancel">Khách hủy</option><option value="noShow">Khách không đến</option></select></Field>
        <Field label="Ghi chú"><input className={inputClass} value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} /></Field>
        {held ? (
          <Field label={`Tiền cọc ${money(booking.deposit)}`}>
            <select className={inputClass} value={deposit} onChange={(event) => setDeposit(event.target.value as "REFUND" | "FORFEIT")}>
              <option value="REFUND">Hoàn cọc cho khách (lập phiếu chi)</option>
              <option value="FORFEIT">Giữ cọc (khách mất cọc)</option>
            </select>
          </Field>
        ) : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function StayModal({ booking, type, room, products, onClose, onChanged }: { booking: Booking; type: RoomType | undefined; room: Room | undefined; products: Product[]; onClose: () => void; onChanged: () => void }) {
  const [term, setTerm] = useState("");
  const [productId, setProductId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [discount, setDiscount] = useState("0");
  const [method, setMethod] = useState<"CASH" | "TRANSFER" | "CARD" | "SPLIT">("CASH");
  const [parts, setParts] = useState(EMPTY_SPLIT);
  const [paid, setPaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ orderId: string; orderCode: string; total: number; prepaid: number; paid: number; debt: number; change: number; depositRefund: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const lowered = term.trim().toLowerCase();
  const matches = lowered ? products.filter((product) => product.name.toLowerCase().includes(lowered) || product.sku.toLowerCase().includes(lowered)).slice(0, 8) : [];
  const product = products.find((item) => item.id === productId);
  const charge = type ? checkoutCharge(type, { stayType: booking.stayType, checkInAt: new Date(booking.checkInAt), checkOutAt: new Date(booking.checkOutAt), checkedInAt: booking.checkedInAt ? new Date(booking.checkedInAt) : null, adults: booking.adults, children: booking.children }, new Date(now)) : null;
  const services = booking.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountValue = Math.max(0, Math.round(Number(discount) || 0));
  const total = Math.max(0, (charge?.total || 0) + services - discountValue);
  const held = booking.depositStatus === "HELD" ? booking.deposit : 0;
  const due = Math.max(0, total - held);
  const split = method === "SPLIT" ? splitSummary(parts, due) : null;

  async function run(body: unknown) {
    if (busy) return null;
    setBusy(true);
    setError("");
    const failure = await postBooking(body);
    setBusy(false);
    if (failure) setError(failure);
    return failure;
  }
  async function addItem() {
    if (!product) return setError("Chọn hàng hóa, dịch vụ.");
    const amount = Math.round(Number(quantity) || 0);
    if (amount < 1) return setError("Số lượng phải lớn hơn 0.");
    if (!(await run({ action: "addItem", id: booking.id, productId: product.id, unitId: unitId || null, quantity: amount }))) {
      setProductId(""); setUnitId(""); setTerm(""); setQuantity("1");
      onChanged();
    }
  }
  async function removeItem(item: StayItem) {
    if (!confirm(`Bỏ ${item.productName} khỏi phòng?`)) return;
    if (!(await run({ action: "removeItem", itemId: item.id }))) onChanged();
  }
  async function checkOut() {
    if (busy) return;
    if (split?.error) return setError(split.error);
    if (!confirm(`Trả phòng ${room?.name || ""} và lập hóa đơn ${money(total)}đ?`)) return;
    setBusy(true);
    setError("");
    const amountPaid = paid.trim() === "" ? null : Math.max(0, Math.round(Number(paid) || 0));
    const response = await fetch("/api/admin/room-bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "checkOut", id: booking.id, paymentMethod: split ? split.splits[0].method : method, discount: discountValue, amountPaid: split ? null : amountPaid, cashReceived: null, splits: split?.splits ?? null, reference: null }) }).catch(() => null);
    const data = (await response?.json().catch(() => ({}))) as { error?: string } & NonNullable<typeof result>;
    setBusy(false);
    if (!response?.ok) return setError(data?.error || "Không thể trả phòng.");
    setResult(data);
    onChanged();
  }

  if (result) {
    return (
      <ModalShell title="Đã trả phòng" onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={() => window.open(printHref("ORDER", result.orderId), "_blank", "noopener")}><Printer className="mr-2 size-4" />In hóa đơn</Button><Button onClick={onClose}>Xong</Button></>}>
        <div className="grid gap-2 text-sm">
          <p>Hóa đơn <strong>{result.orderCode}</strong>: {money(result.total)}đ</p>
          {result.prepaid ? <p>Đã trừ cọc {money(result.prepaid)}đ</p> : null}
          <p>Khách trả {money(result.paid)}đ{result.debt ? `, còn nợ ${money(result.debt)}đ` : ""}</p>
          {result.depositRefund ? <p className="font-semibold text-amber-700">Hoàn lại cọc dư {money(result.depositRefund)}đ (đã lập phiếu chi)</p> : null}
          <p className="text-slate-500">{room?.name} chuyển sang Chưa dọn.</p>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      title={`${room?.name || "Phòng"} · ${booking.customerName}`}
      onClose={onClose}
      width="max-w-3xl"
      footer={<><Button variant="outline" onClick={onClose}>Đóng</Button><Button onClick={() => void checkOut()} disabled={busy}><DoorOpen className="mr-2 size-4" />{busy ? "Đang xử lý..." : "Trả phòng, thu tiền"}</Button></>}
    >
      <div className="grid gap-4 text-sm">
        <p className="text-slate-600">{booking.code} · {booking.phone} · {STAY_TYPE_LABELS[booking.stayType]} · nhận {booking.checkedInAt ? time(booking.checkedInAt) : time(booking.checkInAt)}, trả dự kiến {time(booking.checkOutAt)}</p>
        <section className="grid gap-2">
          <h3 className="font-semibold">Dịch vụ, minibar</h3>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {booking.items.map((item) => (
              <li key={item.id} className="flex items-center gap-2 px-3 py-2">
                <span className="flex-1">{item.productName} <span className="text-slate-500">× {item.quantity} {item.unitName}</span></span>
                <span>{money(item.price * item.quantity)}</span>
                <button type="button" onClick={() => void removeItem(item)} aria-label={`Bỏ ${item.productName}`} className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
              </li>
            ))}
            {!booking.items.length ? <li className="px-3 py-3 text-slate-500">Chưa dùng dịch vụ nào.</li> : null}
          </ul>
          <div className="grid gap-2 md:grid-cols-[1fr_9rem_6rem_auto] md:items-end">
            <Field label="Hàng hóa, dịch vụ">
              <input className={inputClass} value={product ? product.name : term} onChange={(event) => { setProductId(""); setUnitId(""); setTerm(event.target.value); }} placeholder="Tìm tên hoặc mã hàng" />
              {!product && matches.length ? (
                <ul className="mt-1 max-h-48 overflow-auto rounded-lg border border-slate-200 bg-white shadow">
                  {matches.map((item) => <li key={item.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => setProductId(item.id)}>{item.name} <span className="text-xs text-slate-500">{item.sku} · {money(item.price)}</span></button></li>)}
                </ul>
              ) : null}
            </Field>
            <Field label="Đơn vị">
              <select className={inputClass} value={unitId} onChange={(event) => setUnitId(event.target.value)} disabled={!product}>
                <option value="">{product ? `${product.unit} · ${money(product.price)}` : "—"}</option>
                {product?.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {money(unit.price)}</option>)}
              </select>
            </Field>
            <Field label="Số lượng"><input className={inputClass} type="number" min={1} value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
            <Button variant="outline" onClick={() => void addItem()} disabled={busy}><Plus className="mr-1 size-4" />Thêm</Button>
          </div>
        </section>
        {charge ? (
          <section className="grid gap-1 rounded-lg bg-slate-50 p-3">
            <p className="flex justify-between"><span>Tiền phòng: {charge.priceText}</span><span>{money(charge.base)}</span></p>
            {charge.lateFee ? <p className="flex justify-between text-amber-700"><span>Quá giờ {charge.lateHours} giờ</span><span>{money(charge.lateFee)}</span></p> : null}
            {charge.extra ? <p className="flex justify-between"><span>Phụ thu thêm người</span><span>{money(charge.extra)}</span></p> : null}
            <p className="flex justify-between"><span>Dịch vụ</span><span>{money(services)}</span></p>
            {discountValue ? <p className="flex justify-between"><span>Giảm giá</span><span>−{money(discountValue)}</span></p> : null}
            <p className="flex justify-between font-semibold"><span>Tổng hóa đơn</span><span>{money(total)}</span></p>
            {held ? <p className="flex justify-between"><span>Trừ cọc</span><span>−{money(Math.min(held, total))}</span></p> : null}
            <p className="flex justify-between text-base font-bold"><span>Khách cần trả</span><span>{money(due)}</span></p>
            {held > total ? <p className="text-amber-700">Cọc lớn hơn hóa đơn: hoàn lại khách {money(held - total)}đ.</p> : null}
          </section>
        ) : null}
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Giảm giá"><input className={inputClass} type="number" min={0} value={discount} onChange={(event) => setDiscount(event.target.value)} /></Field>
          <Field label="Thanh toán"><select className={inputClass} value={method} onChange={(event) => setMethod(event.target.value as typeof method)}><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option><option value="CARD">Thẻ</option><option value="SPLIT">Chia nhiều hình thức</option></select></Field>
          {method === "SPLIT" ? null : <Field label="Khách trả"><input className={inputClass} type="number" min={0} value={paid} onChange={(event) => setPaid(event.target.value)} placeholder={money(due)} /></Field>}
        </div>
        {method === "SPLIT" ? <SplitPaymentFields parts={parts} onChange={setParts} due={due} inputClass={inputClass} /> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
