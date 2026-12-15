"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { EmptyState, ModalShell, StatCard, StatusBadge, type Tone } from "@/components/admin/ui";

type Brief = { id: string; code: string; customerName: string; phone: string | null; status: string; checkInAt: string; checkOutAt: string };
type Detail = {
  room: { id: string; name: string; note: string | null; area: string | null; cleanStatus: "CLEAN" | "DIRTY"; buildingName: string | null; typeName: string; priceNight: number; priceHour: number; maxAdults: number; maxChildren: number };
  stay: (Brief & {
    channel: string; adults: number; children: number; checkedInAt: string | null; note: string | null; depositAmount: number;
    items: Array<{ id: string; productName: string; unitName: string; quantity: number; price: number; createdAt: string }>;
    customer: { email: string | null; address: string | null; notes: string | null; totalOrders: number; totalSpent: number } | null;
  }) | null;
  upcoming: Brief[];
  history: Brief[];
  assets: Array<{ id: string; code: string; name: string; group: string; note: string | null; quantity: number; value: number; condition: string; repairs: number }>;
};

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const when = (iso: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));
const CONDITION: Record<string, { label: string; tone: Tone }> = { GOOD: { label: "Tốt", tone: "emerald" }, BROKEN: { label: "Hỏng", tone: "red" }, REPAIRING: { label: "Đang sửa", tone: "amber" } };
const BOOKING: Record<string, { label: string; tone: Tone }> = { BOOKED: { label: "Đã đặt", tone: "blue" }, CHECKED_IN: { label: "Đang ở", tone: "emerald" }, CHECKED_OUT: { label: "Đã trả phòng", tone: "slate" }, CANCELLED: { label: "Đã hủy", tone: "red" }, NO_SHOW: { label: "Không đến", tone: "amber" } };

/** Popup toàn bộ thông tin một phòng; dùng ở Phòng, Tài sản và Lễ tân. */
export function RoomDetailModal({ roomId, title, onClose }: { roomId: string; title: string; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/rooms?id=${encodeURIComponent(roomId)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!alive) return;
        if (response.ok) setDetail(body);
        else setError(body?.error || "Không tải được thông tin phòng.");
      })
      .catch(() => alive && setError("Không kết nối được máy chủ."));
    return () => { alive = false; };
  }, [roomId]);

  const room = detail?.room;
  return (
    <ModalShell title={room ? room.name : title} subtitle={room ? [room.typeName, room.buildingName, room.area, room.note].filter(Boolean).join(" · ") : undefined} onClose={onClose} width="max-w-5xl">
      {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>
        : !detail || !room ? <p className="flex items-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" />Đang tải thông tin phòng...</p>
        : <Body detail={detail} />}
    </ModalShell>
  );
}

function Body({ detail }: { detail: Detail }) {
  const { room, stay, upcoming, history, assets } = detail;
  const status: { label: string; tone: Tone } = stay?.status === "CHECKED_IN" ? { label: "Đang có khách", tone: "emerald" } : stay ? { label: "Quá giờ nhận phòng", tone: "amber" } : { label: "Đang trống", tone: "slate" };
  const broken = assets.filter((asset) => asset.condition !== "GOOD").length;
  const itemsTotal = (stay?.items || []).reduce((sum, item) => sum + item.quantity * item.price, 0);
  return (
    <div className="grid gap-4">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Tình trạng" value={status.label} tone={status.tone} hint={stay ? `${stay.customerName} · ${when(stay.checkInAt)} → ${when(stay.checkOutAt)}` : upcoming[0] ? `Khách tới tiếp: ${when(upcoming[0].checkInAt)}` : "Chưa có đặt phòng sắp tới"} />
        <StatCard label="Dọn phòng" value={room.cleanStatus === "CLEAN" ? "Sạch" : "Chưa dọn"} tone={room.cleanStatus === "CLEAN" ? "emerald" : "amber"} />
        <StatCard label="Tài sản" value={assets.reduce((sum, asset) => sum + asset.quantity, 0)} tone={broken ? "red" : "slate"} hint={broken ? `${broken} mã hỏng / đang sửa` : `${assets.length} mã tài sản, đều tốt`} />
        <StatCard label="Giá phòng" value={money(room.priceNight)} hint={`${money(room.priceHour)}/giờ · tối đa ${room.maxAdults} lớn, ${room.maxChildren} trẻ`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Khách đang ở">
          {stay ? (
            <dl className="grid grid-cols-2 gap-3 p-4 text-sm">
              <Info label="Mã đặt phòng" value={<>{stay.code} <StatusBadge tone={BOOKING[stay.status]?.tone}>{BOOKING[stay.status]?.label}</StatusBadge></>} />
              <Info label="Khách" value={<a className="font-semibold text-teal-700 hover:underline" href={`/admin/customers?search=${encodeURIComponent(stay.phone || stay.customerName)}`}>{stay.customerName}</a>} />
              <Info label="Điện thoại" value={stay.phone || "—"} />
              <Info label="Kênh" value={stay.channel} />
              <Info label="Nhận phòng" value={when(stay.checkedInAt || stay.checkInAt)} />
              <Info label="Trả phòng dự kiến" value={when(stay.checkOutAt)} />
              <Info label="Số khách" value={`${stay.adults} lớn · ${stay.children} trẻ`} />
              <Info label="Tiền cọc" value={money(stay.depositAmount)} />
              {stay.customer ? <Info label="Email" value={stay.customer.email || "—"} /> : null}
              {stay.customer ? <Info label="Đã mua" value={`${stay.customer.totalOrders} đơn · ${money(stay.customer.totalSpent)}`} /> : null}
              {stay.customer?.address ? <Info label="Địa chỉ" value={stay.customer.address} wide /> : null}
              {stay.note || stay.customer?.notes ? <Info label="Ghi chú" value={[stay.note, stay.customer?.notes].filter(Boolean).join(" · ")} wide /> : null}
            </dl>
          ) : <EmptyState title="Phòng đang trống" description="Khi khách nhận phòng, thông tin khách và đặt phòng hiện ở đây." />}
        </Panel>

        <Panel title="Dịch vụ, minibar khách đã dùng" extra={stay?.items.length ? `Tổng ${money(itemsTotal)}` : undefined}>
          {stay?.items.length ? (
            <table className="w-full text-left text-sm">
              <thead><tr><th className="px-4 py-2">Hàng hóa</th><th className="px-4 py-2 text-right">SL</th><th className="px-4 py-2 text-right">Đơn giá</th><th className="px-4 py-2 text-right">Thành tiền</th></tr></thead>
              <tbody>{stay.items.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-4 py-2">{item.productName}<p className="text-xs text-slate-500">{item.unitName} · {when(item.createdAt)}</p></td><td className="px-4 py-2 text-right">{item.quantity}</td><td className="px-4 py-2 text-right">{money(item.price)}</td><td className="px-4 py-2 text-right font-semibold">{money(item.quantity * item.price)}</td></tr>)}</tbody>
            </table>
          ) : <EmptyState title="Chưa dùng dịch vụ" description={stay ? "Thêm dịch vụ, minibar cho khách ở màn Lễ tân." : "Phòng chưa có khách."} />}
        </Panel>
      </section>

      <Panel title="Tài sản trong phòng" extra={<a className="text-teal-700 hover:underline" href={`/admin/room-assets?room=${room.id}`}>Báo hỏng, sửa chữa</a>}>
        {assets.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead><tr><th className="px-4 py-2">Mã</th><th className="px-4 py-2">Tài sản</th><th className="px-4 py-2 text-right">SL</th><th className="px-4 py-2 text-right">Giá trị</th><th className="px-4 py-2">Tình trạng</th></tr></thead>
              <tbody>{assets.map((asset) => <tr key={asset.id} className="border-t border-slate-100"><td className="whitespace-nowrap px-4 py-2">{asset.code}</td><td className="px-4 py-2"><strong>{asset.name}</strong><p className="text-xs text-slate-500">{asset.group}{asset.note ? ` · ${asset.note}` : ""}</p></td><td className="px-4 py-2 text-right">{asset.quantity}</td><td className="px-4 py-2 text-right">{money(asset.value)}</td><td className="px-4 py-2"><StatusBadge tone={CONDITION[asset.condition]?.tone}>{CONDITION[asset.condition]?.label || asset.condition}</StatusBadge>{asset.repairs ? <p className="mt-1 text-xs text-slate-500">{asset.repairs} lần sửa</p> : null}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <EmptyState title="Chưa có tài sản" description="Thêm điều hòa, TV, giường... cho phòng này ở trang Tài sản." />}
      </Panel>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Đặt phòng sắp tới"><BookingTable rows={upcoming} empty="Chưa có đặt phòng sắp tới." /></Panel>
        <Panel title="Lưu trú gần đây"><BookingTable rows={history} empty="Chưa có lượt lưu trú nào." /></Panel>
      </section>
    </div>
  );
}

function Panel({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><h3 className="font-semibold">{title}</h3>{extra ? <span className="text-sm font-semibold text-slate-600">{extra}</span> : null}</div>
      {children}
    </section>
  );
}

function Info({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  return <div className={wide ? "col-span-2" : ""}><dt className="text-xs font-medium text-slate-500">{label}</dt><dd className="mt-0.5 font-medium text-slate-900">{value}</dd></div>;
}

function BookingTable({ rows, empty }: { rows: Brief[]; empty: string }) {
  if (!rows.length) return <p className="px-4 py-6 text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full text-left text-sm">
      <thead><tr><th className="px-4 py-2">Khách</th><th className="px-4 py-2">Thời gian</th><th className="px-4 py-2">Trạng thái</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-100"><td className="px-4 py-2"><strong>{row.customerName}</strong><p className="text-xs text-slate-500">{row.code}{row.phone ? ` · ${row.phone}` : ""}</p></td><td className="whitespace-nowrap px-4 py-2">{when(row.checkInAt)} → {when(row.checkOutAt)}</td><td className="px-4 py-2"><StatusBadge tone={BOOKING[row.status]?.tone || "slate"}>{BOOKING[row.status]?.label || row.status}</StatusBadge></td></tr>)}</tbody>
    </table>
  );
}
