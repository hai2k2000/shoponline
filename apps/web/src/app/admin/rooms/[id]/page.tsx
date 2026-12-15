import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { AdminPage, DataPanel, EmptyState, PageHeader, StatCard, StatusBadge, type Tone } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const money = (value: unknown) => new Intl.NumberFormat("vi-VN").format(Math.round(Number(value) || 0));
const when = (value: Date) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(value);
const CONDITION: Record<string, { label: string; tone: Tone }> = { GOOD: { label: "Tốt", tone: "emerald" }, BROKEN: { label: "Hỏng", tone: "red" }, REPAIRING: { label: "Đang sửa", tone: "amber" } };
const BOOKING: Record<string, { label: string; tone: Tone }> = { BOOKED: { label: "Đã đặt", tone: "blue" }, CHECKED_IN: { label: "Đang ở", tone: "emerald" }, CHECKED_OUT: { label: "Đã trả phòng", tone: "slate" }, CANCELLED: { label: "Đã hủy", tone: "red" }, NO_SHOW: { label: "Không đến", tone: "amber" } };
const linkClass = "inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50";

/** Homestay: toàn bộ thông tin một phòng: tình trạng, khách đang ở, dịch vụ đã dùng, tài sản, lịch đặt. */
export default async function RoomDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireAdminPageUser("orders:read", `/admin/rooms/${id}`);
  await requireAdminPageFeature("rooms");
  const { current } = await currentBranch(user);
  const room = await prisma.room.findUnique({ where: { id }, include: { roomType: true, building: { select: { name: true } } } });
  if (!room || room.status !== "ACTIVE" || (current && room.branchId && room.branchId !== current.id)) notFound();

  const now = new Date();
  const [assets, upcoming, history] = await Promise.all([
    prisma.roomAsset.findMany({ where: { roomId: id, status: "ACTIVE" }, orderBy: { code: "asc" }, include: { _count: { select: { repairs: true } } } }),
    prisma.roomBooking.findMany({ where: { roomId: id, status: { in: ["BOOKED", "CHECKED_IN"] }, checkOutAt: { gt: now } }, orderBy: { checkInAt: "asc" }, take: 20, include: { items: { orderBy: { createdAt: "asc" } } } }),
    prisma.roomBooking.findMany({ where: { roomId: id, status: "CHECKED_OUT" }, orderBy: { checkOutAt: "desc" }, take: 10 }),
  ]);
  const stay = upcoming.find((booking) => booking.status === "CHECKED_IN") || upcoming.find((booking) => booking.checkInAt <= now);
  const later = upcoming.filter((booking) => booking !== stay);
  const customer = stay?.customerId ? await prisma.customer.findUnique({ where: { id: stay.customerId }, select: { name: true, phone: true, email: true, address: true, notes: true, totalOrders: true, totalSpent: true } }) : null;
  const status = stay?.status === "CHECKED_IN" ? { label: "Đang có khách", tone: "emerald" as Tone } : stay ? { label: "Quá giờ nhận phòng", tone: "amber" as Tone } : { label: "Đang trống", tone: "slate" as Tone };
  const itemsTotal = (stay?.items || []).reduce((sum, item) => sum + item.quantity * Number(item.price), 0);
  const broken = assets.filter((asset) => asset.condition !== "GOOD").length;
  const place = [room.building?.name, room.area].filter(Boolean).join(" · ");
  const customerQuery = stay ? encodeURIComponent(stay.phone || stay.customerName) : "";

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Lưu trú / Phòng"
        title={room.name}
        description={[room.roomType.name, place, room.note].filter(Boolean).join(" · ")}
        action={<><Link className={linkClass} href="/admin/rooms">Danh sách phòng</Link><a className={linkClass} href={`/admin/room-assets?room=${room.id}`}>Quản lý tài sản</a><a className={linkClass} href="/admin/front-desk">Lễ tân</a></>}
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tình trạng" value={status.label} tone={status.tone} hint={stay ? `${stay.customerName} · ${when(stay.checkInAt)} → ${when(stay.checkOutAt)}` : later[0] ? `Khách tới tiếp: ${when(later[0].checkInAt)}` : "Chưa có đặt phòng sắp tới"} />
        <StatCard label="Dọn phòng" value={room.cleanStatus === "CLEAN" ? "Sạch" : "Chưa dọn"} tone={room.cleanStatus === "CLEAN" ? "emerald" : "amber"} />
        <StatCard label="Tài sản" value={assets.reduce((sum, asset) => sum + asset.quantity, 0)} tone={broken ? "red" : "slate"} hint={broken ? `${broken} mã hỏng / đang sửa` : `${assets.length} mã tài sản, đều tốt`} />
        <StatCard label="Giá phòng" value={money(room.roomType.priceNight)} hint={`${money(room.roomType.priceHour)}/giờ · tối đa ${room.roomType.maxAdults} lớn, ${room.roomType.maxChildren} trẻ`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Khách đang ở">
          {stay ? (
            <dl className="grid grid-cols-2 gap-3 p-4 text-sm">
              <Info label="Mã đặt phòng" value={<>{stay.code} <StatusBadge tone={BOOKING[stay.status].tone}>{BOOKING[stay.status].label}</StatusBadge></>} />
              <Info label="Khách" value={<a className="font-semibold text-teal-700 hover:underline" href={`/admin/customers?search=${customerQuery}`}>{stay.customerName}</a>} />
              <Info label="Điện thoại" value={stay.phone || "—"} />
              <Info label="Kênh" value={stay.channel} />
              <Info label="Nhận phòng" value={when(stay.checkedInAt || stay.checkInAt)} />
              <Info label="Trả phòng dự kiến" value={when(stay.checkOutAt)} />
              <Info label="Số khách" value={`${stay.adults} lớn · ${stay.children} trẻ`} />
              <Info label="Tiền cọc" value={money(stay.depositAmount)} />
              {customer ? <Info label="Email" value={customer.email || "—"} /> : null}
              {customer ? <Info label="Đã mua" value={`${customer.totalOrders} đơn · ${money(customer.totalSpent)}`} /> : null}
              {customer?.address ? <Info label="Địa chỉ" value={customer.address} wide /> : null}
              {stay.note || customer?.notes ? <Info label="Ghi chú" value={[stay.note, customer?.notes].filter(Boolean).join(" · ")} wide /> : null}
            </dl>
          ) : <EmptyState title="Phòng đang trống" description="Khi khách nhận phòng, thông tin khách và đặt phòng hiện ở đây." />}
        </Panel>

        <Panel title="Dịch vụ, minibar khách đã dùng" extra={stay?.items.length ? `Tổng ${money(itemsTotal)}` : undefined}>
          {stay?.items.length ? (
            <table className="w-full text-left text-sm">
              <thead><tr><th className="px-4 py-2">Hàng hóa</th><th className="px-4 py-2 text-right">SL</th><th className="px-4 py-2 text-right">Đơn giá</th><th className="px-4 py-2 text-right">Thành tiền</th></tr></thead>
              <tbody>{stay.items.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-4 py-2">{item.productName}<p className="text-xs text-slate-500">{item.unitName} · {when(item.createdAt)}</p></td><td className="px-4 py-2 text-right">{item.quantity}</td><td className="px-4 py-2 text-right">{money(item.price)}</td><td className="px-4 py-2 text-right font-semibold">{money(item.quantity * Number(item.price))}</td></tr>)}</tbody>
            </table>
          ) : <EmptyState title="Chưa dùng dịch vụ" description={stay ? "Thêm dịch vụ, minibar cho khách ở màn Lễ tân." : "Phòng chưa có khách."} />}
        </Panel>
      </section>

      <Panel title="Tài sản trong phòng" extra={<a className="text-teal-700 hover:underline" href={`/admin/room-assets?room=${room.id}`}>Báo hỏng, sửa chữa</a>}>
        {assets.length ? (
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead><tr><th className="px-4 py-2">Mã</th><th className="px-4 py-2">Tài sản</th><th className="px-4 py-2 text-right">SL</th><th className="px-4 py-2 text-right">Giá trị</th><th className="px-4 py-2">Tình trạng</th></tr></thead>
            <tbody>{assets.map((asset) => <tr key={asset.id} className="border-t border-slate-100"><td className="whitespace-nowrap px-4 py-2">{asset.code}</td><td className="px-4 py-2"><strong>{asset.name}</strong><p className="text-xs text-slate-500">{asset.group}{asset.note ? ` · ${asset.note}` : ""}</p></td><td className="px-4 py-2 text-right">{asset.quantity}</td><td className="px-4 py-2 text-right">{money(asset.value)}</td><td className="px-4 py-2"><StatusBadge tone={CONDITION[asset.condition].tone}>{CONDITION[asset.condition].label}</StatusBadge>{asset._count.repairs ? <p className="mt-1 text-xs text-slate-500">{asset._count.repairs} lần sửa</p> : null}</td></tr>)}</tbody>
          </table>
        ) : <EmptyState title="Chưa có tài sản" description="Thêm điều hòa, TV, giường... cho phòng này ở trang Tài sản." />}
      </Panel>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Đặt phòng sắp tới">
          <BookingTable rows={later} empty="Chưa có đặt phòng sắp tới." />
        </Panel>
        <Panel title="Lưu trú gần đây">
          <BookingTable rows={history} empty="Chưa có lượt lưu trú nào." />
        </Panel>
      </section>
    </AdminPage>
  );
}

function Panel({ title, extra, children }: { title: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <DataPanel>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><h2 className="font-semibold">{title}</h2>{extra ? <span className="text-sm font-semibold text-slate-600">{extra}</span> : null}</div>
      {children}
    </DataPanel>
  );
}

function Info({ label, value, wide }: { label: string; value: React.ReactNode; wide?: boolean }) {
  return <div className={wide ? "col-span-2" : ""}><dt className="text-xs font-medium text-slate-500">{label}</dt><dd className="mt-0.5 font-medium text-slate-900">{value}</dd></div>;
}

function BookingTable({ rows, empty }: { rows: Array<{ id: string; code: string; customerName: string; phone: string | null; status: string; checkInAt: Date; checkOutAt: Date }>; empty: string }) {
  if (!rows.length) return <p className="px-4 py-6 text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full text-left text-sm">
      <thead><tr><th className="px-4 py-2">Khách</th><th className="px-4 py-2">Thời gian</th><th className="px-4 py-2">Trạng thái</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-100"><td className="px-4 py-2"><strong>{row.customerName}</strong><p className="text-xs text-slate-500">{row.code}{row.phone ? ` · ${row.phone}` : ""}</p></td><td className="whitespace-nowrap px-4 py-2">{when(row.checkInAt)} → {when(row.checkOutAt)}</td><td className="px-4 py-2"><StatusBadge tone={BOOKING[row.status]?.tone || "slate"}>{BOOKING[row.status]?.label || row.status}</StatusBadge></td></tr>)}</tbody>
    </table>
  );
}
