import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { adminFeatureResponse } from "@/lib/admin-feature";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { getCurrentUser } from "@/lib/auth";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { archiveBuilding, archivePriceBook, archiveRoom, archiveRoomType, saveBuilding, savePriceBook, saveRoom, saveRoomType, setPriceBookActive, setRoomClean } from "@/server/services/room-service";

const id = z.string().min(1).max(64);
const count = z.number().int().min(0).max(50);
const money = z.number().min(0).max(1_000_000_000);
const optionalText = (max: number) => z.string().trim().max(max).nullable().default(null).transform((value) => value || null);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("saveType"), id: id.nullable().default(null),
    code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(80),
    standardAdults: count.default(2), standardChildren: count.default(0), maxAdults: count.default(2), maxChildren: count.default(0),
    priceNight: money.default(0), priceSession: money.default(0), priceHour: money.default(0),
    extraHourPrice: money.default(0), extraAdultPrice: money.default(0), extraChildPrice: money.default(0),
    amenities: optionalText(300), description: optionalText(1000), buildingId: id.nullable().default(null),
  }),
  z.object({ action: z.literal("archiveType"), id }),
  z.object({ action: z.literal("saveRoom"), id: id.nullable().default(null), name: z.string().trim().min(1).max(60), roomTypeId: id, buildingId: id.nullable().default(null), area: optionalText(60), sortOrder: z.number().int().min(0).max(9999).default(0), note: optionalText(200) }),
  z.object({ action: z.literal("archiveRoom"), id }),
  z.object({ action: z.literal("setClean"), id, clean: z.boolean() }),
  z.object({
    action: z.literal("savePriceBook"), id: id.nullable().default(null),
    name: z.string().trim().min(1).max(80),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    priority: z.number().int().min(0).max(100).default(0),
    items: z.array(z.object({ roomTypeId: id, priceNight: money.nullable().default(null), priceSession: money.nullable().default(null), priceHour: money.nullable().default(null) })).max(200),
  }),
  z.object({ action: z.literal("setPriceBookActive"), id, active: z.boolean() }),
  z.object({ action: z.literal("archivePriceBook"), id }),
  z.object({ action: z.literal("saveBuilding"), id: id.nullable().default(null), name: z.string().trim().min(1).max(80), address: optionalText(200), phone: optionalText(30), note: optionalText(300), sortOrder: z.number().int().min(0).max(9999).default(0) }),
  z.object({ action: z.literal("archiveBuilding"), id }),
]);

/** Homestay: tòa nhà, hạng phòng và phòng (JSON only). Bản ghi mới thuộc chi nhánh đang làm việc. */
/** Popup chi tiết phòng (?id=): tình trạng, khách đang ở, dịch vụ đã dùng, tài sản, lịch đặt. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !canReadAdminPage(user.role, "orders:read")) return NextResponse.json({ error: "Bạn không có quyền xem phòng." }, { status: 403 });
  const featureResponse = await adminFeatureResponse("rooms");
  if (featureResponse) return featureResponse;
  const roomId = (request.nextUrl.searchParams.get("id") || "").slice(0, 64);
  const { current } = await currentBranch(user);
  const room = roomId ? await prisma.room.findUnique({ where: { id: roomId }, include: { roomType: true, building: { select: { name: true } } } }) : null;
  if (!room || room.status !== "ACTIVE" || (current && room.branchId && room.branchId !== current.id)) return NextResponse.json({ error: "Không tìm thấy phòng." }, { status: 404 });

  const now = new Date();
  const [assets, upcoming, history] = await Promise.all([
    prisma.roomAsset.findMany({ where: { roomId, status: "ACTIVE" }, orderBy: { code: "asc" }, include: { _count: { select: { repairs: true } } } }),
    prisma.roomBooking.findMany({ where: { roomId, status: { in: ["BOOKED", "CHECKED_IN"] }, checkOutAt: { gt: now } }, orderBy: { checkInAt: "asc" }, take: 20, include: { items: { orderBy: { createdAt: "asc" } } } }),
    prisma.roomBooking.findMany({ where: { roomId, status: "CHECKED_OUT" }, orderBy: { checkOutAt: "desc" }, take: 10 }),
  ]);
  const stay = upcoming.find((booking) => booking.status === "CHECKED_IN") || upcoming.find((booking) => booking.checkInAt <= now) || null;
  const customer = stay?.customerId ? await prisma.customer.findUnique({ where: { id: stay.customerId }, select: { email: true, address: true, notes: true, totalOrders: true, totalSpent: true } }) : null;
  const brief = (booking: (typeof history)[number]) => ({ id: booking.id, code: booking.code, customerName: booking.customerName, phone: booking.phone, status: booking.status, checkInAt: booking.checkInAt, checkOutAt: booking.checkOutAt });
  return NextResponse.json({
    room: {
      id: room.id, name: room.name, note: room.note, area: room.area, cleanStatus: room.cleanStatus, buildingName: room.building?.name || null,
      typeName: room.roomType.name, priceNight: Number(room.roomType.priceNight), priceHour: Number(room.roomType.priceHour), maxAdults: room.roomType.maxAdults, maxChildren: room.roomType.maxChildren,
    },
    stay: stay ? {
      ...brief(stay), channel: stay.channel, adults: stay.adults, children: stay.children, checkedInAt: stay.checkedInAt, note: stay.note, depositAmount: Number(stay.depositAmount),
      items: stay.items.map((item) => ({ id: item.id, productName: item.productName, unitName: item.unitName, quantity: item.quantity, price: Number(item.price), createdAt: item.createdAt })),
      customer: customer ? { ...customer, totalSpent: Number(customer.totalSpent) } : null,
    } : null,
    upcoming: upcoming.filter((booking) => booking !== stay).map(brief),
    history: history.map(brief),
    assets: assets.map((asset) => ({ id: asset.id, code: asset.code, name: asset.name, group: asset.group, note: asset.note, quantity: asset.quantity, value: Number(asset.value), condition: asset.condition, repairs: asset._count.repairs })),
  });
}

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    async (input, user) => {
      const branchId = (await currentBranch(user)).current?.id ?? null;
      return prisma.$transaction(async (tx) => {
        switch (input.action) {
          case "saveType": return saveRoomType(tx, { ...input, branchId }, user.id);
          case "archiveType": return archiveRoomType(tx, input.id, user.id);
          case "saveRoom": return saveRoom(tx, { ...input, branchId }, user.id);
          case "setClean": return setRoomClean(tx, input.id, input.clean, user.id);
          case "savePriceBook": return savePriceBook(tx, { ...input, branchId }, user.id);
          case "setPriceBookActive": return setPriceBookActive(tx, input.id, input.active, user.id);
          case "archivePriceBook": return archivePriceBook(tx, input.id, user.id);
          case "saveBuilding": return saveBuilding(tx, { ...input, branchId }, user.id);
          case "archiveBuilding": return archiveBuilding(tx, input.id, user.id);
          default: return archiveRoom(tx, input.id, user.id);
        }
      });
    },
    { forbidden: "Bạn không có quyền thiết lập phòng.", invalid: "Dữ liệu phòng không hợp lệ.", duplicate: "Mã hoặc tên bị trùng.", failed: "Không thể lưu phòng.", feature: "rooms" });
}
