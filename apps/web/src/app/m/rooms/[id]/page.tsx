import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { roomRates } from "@/server/services/room-booking-service";
import { mobileContext } from "../../context";
import { RoomDetail } from "./RoomDetail";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 3_600_000;

/** Một phòng trên điện thoại: nhận khách vãng lai, nhận phòng đã đặt, thêm dịch vụ, trả phòng thu tiền. */
export default async function MobileRoomPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ b?: string }> }) {
  const [{ id }, { b }] = await Promise.all([params, searchParams]);
  const { user, branchWhere } = await mobileContext(`/m/rooms/${id}`, b);
  const end = new Date(vnDateFromIso(vnTodayIso()).getTime() + DAY_MS);
  const room = await prisma.room.findFirst({ where: { id, status: "ACTIVE", ...branchWhere }, include: { building: { select: { name: true } }, roomType: true } });
  if (!room) notFound();
  const [booking, rates, products] = await Promise.all([
    prisma.roomBooking.findFirst({
      where: { roomId: room.id, OR: [{ status: "CHECKED_IN" }, { status: "BOOKED", checkInAt: { lt: end } }] },
      orderBy: [{ status: "asc" }, { checkInAt: "asc" }],
      include: { items: { orderBy: { createdAt: "asc" }, select: { id: true, productName: true, unitName: true, quantity: true, price: true } } },
    }),
    roomRates(prisma, room.roomTypeId),
    prisma.product.findMany({
      where: { status: { in: ["ACTIVE", "HIDDEN"] }, parentId: null, variants: { none: {} }, NOT: { sku: { startsWith: "ROOM-" } } },
      orderBy: { name: "asc" },
      take: 500,
      select: { id: true, name: true, unit: true, salePrice: true, promotionPrice: true },
    }),
  ]);
  const type = room.roomType;
  const back = `/m/rooms${b ? `?b=${b}` : ""}`;
  return (
    <div className="grid gap-4">
      <Link href={back} className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700"><ChevronLeft className="size-4" />Danh sách phòng</Link>
      <div>
        <h1 className="text-xl font-bold">{room.name}</h1>
        <p className="text-sm text-slate-500">{[room.building?.name, room.area, type.name].filter(Boolean).join(" · ")}</p>
      </div>
      <RoomDetail
        canWrite={hasPermission(user, "orders:write")}
        back={back}
        room={{ id: room.id, dirty: room.cleanStatus === "DIRTY" }}
        type={{
          id: type.id, name: type.name, standardAdults: type.standardAdults, standardChildren: type.standardChildren, maxAdults: type.maxAdults,
          priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour),
          extraAdultPrice: Number(type.extraAdultPrice), extraChildPrice: Number(type.extraChildPrice), extraHourPrice: Number(type.extraHourPrice), rates,
        }}
        booking={booking ? {
          id: booking.id, code: booking.code, status: booking.status, customerName: booking.customerName, phone: booking.phone, stayType: booking.stayType,
          checkInAt: booking.checkInAt.toISOString(), checkOutAt: booking.checkOutAt.toISOString(), checkedInAt: booking.checkedInAt?.toISOString() || null,
          adults: booking.adults, children: booking.children, deposit: booking.depositStatus === "HELD" ? Number(booking.depositAmount) : 0,
          items: booking.items.map((item) => ({ ...item, price: Number(item.price) })),
        } : null}
        products={products.map((product) => ({ id: product.id, name: product.name, unit: product.unit, price: Number(product.promotionPrice || product.salePrice) }))}
      />
    </div>
  );
}
