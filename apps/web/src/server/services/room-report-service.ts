/* Homestay: báo cáo lưu trú (công suất phòng, doanh thu theo hạng phòng và kênh) và số liệu cho Dashboard. */
import type { Prisma } from "@/generated/prisma/client";

type Db = Pick<Prisma.TransactionClient, "room" | "roomType" | "roomBooking" | "order" | "roomBuilding">;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Ngày theo giờ Việt Nam, tính bằng số ngày kể từ 1970. */
const vnDay = (time: number) => Math.floor((time + 7 * HOUR_MS) / DAY_MS);
const isoDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const LIVE = ["BOOKED", "CHECKED_IN", "CHECKED_OUT"] as const;

/** Số đêm của một đặt phòng ngày đêm rơi vào ngày [fromDay, toDay). */
function nightsIn(checkInAt: Date, checkOutAt: Date, fromDay: number, toDay: number) {
  const start = vnDay(checkInAt.getTime());
  const end = Math.max(start + 1, vnDay(checkOutAt.getTime()));
  return Math.max(0, Math.min(end, toDay) - Math.max(start, fromDay));
}

/**
 * Báo cáo lưu trú trong khoảng [gte, lt).
 * - Công suất = đêm phòng đã bán (đặt ngày đêm chưa hủy) / (số phòng đang kinh doanh × số ngày).
 * - Doanh thu = hóa đơn của các lượt trả phòng trong khoảng; tiền phòng là dòng hàng ROOM-…, còn lại là dịch vụ.
 * shortcut: số phòng lấy theo hiện tại, không theo lịch sử mở / đóng phòng; cần thì lưu ngày mở phòng.
 */
export async function stayReport(db: Db, bounds: { gte?: Date; lt?: Date }, branchId: string | null) {
  const branchWhere = branchId ? { OR: [{ branchId }, { branchId: null }] } : {};
  const today = vnDay(Date.now());
  const [types, allRooms, buildings] = await Promise.all([
    db.roomType.findMany({ where: branchWhere, select: { id: true, name: true, status: true }, orderBy: { name: "asc" } }),
    db.room.findMany({ where: branchWhere, select: { id: true, roomTypeId: true, buildingId: true, status: true } }),
    db.roomBuilding.findMany({ where: branchWhere, select: { id: true, name: true, status: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const rooms = allRooms.filter((room) => room.status === "ACTIVE");
  const buildingOfRoom = new Map(allRooms.map((room) => [room.id, room.buildingId]));
  /** Tòa của một lượt ở theo phòng đã xếp; chưa xếp phòng hoặc phòng chưa gán tòa gom vào "". */
  const buildingOf = (roomId: string | null) => (roomId ? buildingOfRoom.get(roomId) ?? "" : "");
  const first = bounds.gte ? null : await db.roomBooking.findFirst({ where: { ...(branchId ? { branchId } : {}) }, orderBy: { checkInAt: "asc" }, select: { checkInAt: true } });
  const fromDay = vnDay((bounds.gte ?? first?.checkInAt ?? new Date()).getTime());
  const toDay = bounds.lt ? vnDay(bounds.lt.getTime()) : today + 1;
  const days = Math.max(1, toDay - fromDay);
  const rangeStart = new Date(fromDay * DAY_MS - 7 * HOUR_MS);
  const rangeEnd = new Date(toDay * DAY_MS - 7 * HOUR_MS);
  const bookingBranch = branchId ? { branchId } : {};

  const [stays, created, checkedOut] = await Promise.all([
    db.roomBooking.findMany({ where: { ...bookingBranch, status: { in: [...LIVE] }, stayType: "NIGHT", checkInAt: { lt: rangeEnd }, checkOutAt: { gt: rangeStart } }, select: { roomTypeId: true, roomId: true, checkInAt: true, checkOutAt: true } }),
    db.roomBooking.findMany({ where: { ...bookingBranch, createdAt: { gte: rangeStart, lt: rangeEnd } }, select: { channel: true, status: true } }),
    db.roomBooking.findMany({
      where: { ...bookingBranch, status: "CHECKED_OUT", checkedOutAt: { gte: rangeStart, lt: rangeEnd }, orderId: { not: null } },
      select: { roomTypeId: true, roomId: true, channel: true, orderId: true },
    }),
  ]);
  const orders = new Map((await db.order.findMany({ where: { id: { in: checkedOut.map((stay) => stay.orderId!) } }, select: { id: true, total: true, items: { select: { total: true, product: { select: { sku: true } } } } } })).map((order) => [order.id, order]));

  const roomCount = new Map<string, number>();
  const buildingRooms = new Map<string, number>();
  for (const room of rooms) {
    roomCount.set(room.roomTypeId, (roomCount.get(room.roomTypeId) || 0) + 1);
    buildingRooms.set(room.buildingId ?? "", (buildingRooms.get(room.buildingId ?? "") || 0) + 1);
  }
  const nightsByType = new Map<string, number>();
  const nightsByBuilding = new Map<string, number>();
  const nightsByDay = new Map<number, number>();
  for (const stay of stays) {
    const nights = nightsIn(stay.checkInAt, stay.checkOutAt, fromDay, toDay);
    nightsByType.set(stay.roomTypeId, (nightsByType.get(stay.roomTypeId) || 0) + nights);
    nightsByBuilding.set(buildingOf(stay.roomId), (nightsByBuilding.get(buildingOf(stay.roomId)) || 0) + nights);
    const start = Math.max(fromDay, vnDay(stay.checkInAt.getTime()));
    const end = Math.min(toDay, Math.max(vnDay(stay.checkInAt.getTime()) + 1, vnDay(stay.checkOutAt.getTime())));
    for (let day = start; day < end; day++) nightsByDay.set(day, (nightsByDay.get(day) || 0) + 1);
  }

  type Money = { stays: number; room: number; service: number; total: number };
  const empty = (): Money => ({ stays: 0, room: 0, service: 0, total: 0 });
  const revenueByType = new Map<string, Money>();
  const revenueByChannel = new Map<string, Money>();
  const revenueByBuilding = new Map<string, Money>();
  for (const stay of checkedOut) {
    const order = orders.get(stay.orderId!);
    if (!order) continue;
    const room = order.items.filter((item) => item.product?.sku.startsWith("ROOM-")).reduce((sum, item) => sum + Number(item.total), 0);
    const items = order.items.reduce((sum, item) => sum + Number(item.total), 0);
    const total = Number(order.total);
    for (const [map, key] of [[revenueByType, stay.roomTypeId], [revenueByChannel, stay.channel], [revenueByBuilding, buildingOf(stay.roomId)]] as const) {
      const row = map.get(key) ?? empty();
      row.stays += 1; row.room += room; row.service += items - room; row.total += total;
      map.set(key, row);
    }
  }

  const channelCounts = new Map<string, { booked: number; cancelled: number; noShow: number }>();
  for (const booking of created) {
    const row = channelCounts.get(booking.channel) ?? { booked: 0, cancelled: 0, noShow: 0 };
    row.booked += 1;
    if (booking.status === "CANCELLED") row.cancelled += 1;
    if (booking.status === "NO_SHOW") row.noShow += 1;
    channelCounts.set(booking.channel, row);
  }

  const totalRooms = rooms.length;
  const soldNights = [...nightsByType.values()].reduce((sum, value) => sum + value, 0);
  const pct = (sold: number, capacity: number) => (capacity ? Math.round((sold / capacity) * 1000) / 10 : 0);
  const byType = types
    .filter((type) => roomCount.get(type.id) || nightsByType.get(type.id) || revenueByType.get(type.id))
    .map((type) => {
      const capacity = (roomCount.get(type.id) || 0) * days;
      const sold = nightsByType.get(type.id) || 0;
      return { name: type.status === "ARCHIVED" ? `${type.name} (đã ngừng)` : type.name, rooms: roomCount.get(type.id) || 0, sold, occupancy: pct(sold, capacity), ...(revenueByType.get(type.id) ?? empty()) };
    });
  const buildingRow = (key: string, name: string) => {
    const sold = nightsByBuilding.get(key) || 0;
    return { name, rooms: buildingRooms.get(key) || 0, sold, occupancy: pct(sold, (buildingRooms.get(key) || 0) * days), ...(revenueByBuilding.get(key) ?? empty()) };
  };
  const hasData = (key: string) => buildingRooms.get(key) || nightsByBuilding.get(key) || revenueByBuilding.get(key);
  // Không có tòa nhà nào thì để trống, trang báo cáo ẩn bảng.
  const byBuilding = buildings.length
    ? [...buildings.filter((item) => hasData(item.id)).map((item) => buildingRow(item.id, item.status === "ARCHIVED" ? `${item.name} (đã ngừng)` : item.name)), ...(hasData("") ? [buildingRow("", "Chưa gán tòa / chưa xếp phòng")] : [])]
    : [];
  const byChannel = [...new Set([...channelCounts.keys(), ...revenueByChannel.keys()])].sort().map((channel) => ({ channel, ...(channelCounts.get(channel) ?? { booked: 0, cancelled: 0, noShow: 0 }), ...(revenueByChannel.get(channel) ?? empty()) }));
  const daily = Array.from({ length: Math.min(days, 92) }, (_, index) => toDay - 1 - index).map((day) => ({ date: isoDay(day), sold: nightsByDay.get(day) || 0, occupancy: pct(nightsByDay.get(day) || 0, totalRooms) }));
  // Hạng phòng đã ngừng vẫn hiện khi có số liệu trong kỳ, để tổng khớp với các dòng.
  const revenue = byType.reduce((sum, row) => sum + row.total, 0);
  return {
    from: isoDay(fromDay), to: isoDay(toDay - 1), days, totalRooms, soldNights,
    occupancy: pct(soldNights, totalRooms * days),
    revenue, stays: checkedOut.length,
    /** Doanh thu tiền phòng bình quân mỗi đêm phòng đã bán (ADR) và trên mỗi đêm phòng sẵn có (RevPAR). */
    adr: soldNights ? Math.round(byType.reduce((sum, row) => sum + row.room, 0) / soldNights) : 0,
    revpar: totalRooms ? Math.round(byType.reduce((sum, row) => sum + row.room, 0) / (totalRooms * days)) : 0,
    byType, byBuilding, byChannel, daily,
  };
}

/** Số liệu lưu trú hôm nay cho Dashboard và Lễ tân. */
export async function stayToday(db: Db, branchId: string | null) {
  const branchWhere = branchId ? { OR: [{ branchId }, { branchId: null }] } : {};
  const bookingBranch = branchId ? { branchId } : {};
  const today = vnDay(Date.now());
  const start = new Date(today * DAY_MS - 7 * HOUR_MS);
  const end = new Date(start.getTime() + DAY_MS);
  const [rooms, inHouse, arrivals, departures, dirty] = await Promise.all([
    db.room.count({ where: { status: "ACTIVE", ...branchWhere } }),
    db.roomBooking.count({ where: { ...bookingBranch, status: "CHECKED_IN" } }),
    db.roomBooking.count({ where: { ...bookingBranch, status: "BOOKED", checkInAt: { lt: end } } }),
    db.roomBooking.count({ where: { ...bookingBranch, status: "CHECKED_IN", checkOutAt: { lt: end } } }),
    db.room.count({ where: { status: "ACTIVE", cleanStatus: "DIRTY", ...branchWhere } }),
  ]);
  return { rooms, inHouse, arrivals, departures, dirty };
}
