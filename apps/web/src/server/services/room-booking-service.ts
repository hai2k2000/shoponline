import type { CashFund, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { estimateStay, type StayType } from "@/lib/room-pricing";
import { createCashVoucher } from "@/server/services/cash-book-service";

/* ------------------------------------------------------------------ */
/* Homestay: đặt phòng, phòng trống, tiền cọc                           */
/* ------------------------------------------------------------------ */

export const BOOKING_STATUS_LABELS: Record<string, string> = {
  BOOKED: "Đã đặt",
  CHECKED_IN: "Đang ở",
  CHECKED_OUT: "Đã trả phòng",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Khách không đến",
};
/** Đặt phòng còn giữ phòng. */
export const ACTIVE_BOOKING = ["BOOKED", "CHECKED_IN"] as const;
export const BOOKING_CHANNELS = ["Khách đến trực tiếp", "Điện thoại", "Facebook / Zalo", "Website", "OTA"] as const;
/** Danh mục phiếu thu/chi tiền cọc đặt phòng (báo cáo tài chính không tính là thu nhập/chi phí). */
export const ROOM_DEPOSIT_RECEIPT_CATEGORY = "Thu tiền cọc đặt phòng";
export const ROOM_DEPOSIT_REFUND_CATEGORY = "Hoàn cọc đặt phòng";

const MAX_STAY_MS = 90 * 24 * 3_600_000;
const money = (value: number) => value.toLocaleString("vi-VN");
const timeText = (date: Date) => {
  const local = new Date(date.getTime() + 7 * 3_600_000).toISOString();
  return `${local.slice(11, 16)} ${local.slice(8, 10)}/${local.slice(5, 7)}`;
};

function bookingCode() {
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString();
  return `DP${now.slice(2, 4)}${now.slice(5, 7)}${now.slice(8, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

type Db = Pick<Prisma.TransactionClient, "roomType" | "room" | "roomBooking">;

/** Đặt phòng còn hiệu lực chồng lên khung [from, to). */
function overlapping(db: Db, from: Date, to: Date, where: Prisma.RoomBookingWhereInput) {
  return db.roomBooking.findMany({
    where: { ...where, status: { in: [...ACTIVE_BOOKING] }, checkInAt: { lt: to }, checkOutAt: { gt: from } },
    select: { id: true, code: true, customerName: true, roomTypeId: true, roomId: true, checkInAt: true },
  });
}

/** Phòng trống theo hạng phòng trong khung giờ: free = số phòng − số đặt phòng chồng giờ (kể cả chưa xếp phòng). */
export async function roomAvailability(db: Db, from: Date, to: Date, branchId: string | null, exceptId: string | null = null) {
  const branchWhere = branchId ? { OR: [{ branchId }, { branchId: null }] } : {};
  const [types, rooms, bookings] = await Promise.all([
    db.roomType.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.room.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ area: "asc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, area: true, roomTypeId: true } }),
    overlapping(db, from, to, exceptId ? { id: { not: exceptId } } : {}),
  ]);
  const takenRooms = new Set(bookings.map((booking) => booking.roomId).filter(Boolean));
  return types.map((type) => {
    const ofType = rooms.filter((room) => room.roomTypeId === type.id);
    const taken = bookings.filter((booking) => booking.roomTypeId === type.id).length;
    return { roomTypeId: type.id, name: type.name, total: ofType.length, taken, free: Math.max(0, ofType.length - taken), freeRooms: ofType.filter((room) => !takenRooms.has(room.id)).map(({ id, name, area }) => ({ id, name, area })) };
  });
}

export type BookingInput = {
  id: string | null;
  customerId: string | null;
  customerName: string;
  phone: string | null;
  channel: string;
  roomTypeId: string;
  roomId: string | null;
  stayType: StayType;
  checkInAt: Date;
  checkOutAt: Date;
  adults: number;
  children: number;
  note: string | null;
  deposit: { amount: number; fund: CashFund } | null;
  branchId: string | null;
};

/** Thêm/sửa đặt phòng còn chờ nhận. Chặn trùng phòng và vượt số phòng của hạng phòng. */
export async function saveBooking(tx: Prisma.TransactionClient, input: BookingInput, userId: string) {
  const typedPhone = input.phone?.replace(/[^\d+]/g, "") || "";
  const customer = input.customerId
    ? await tx.customer.findUnique({ where: { id: input.customerId }, select: { id: true, name: true, phone: true, status: true } })
    : typedPhone
      ? await tx.customer.findFirst({ where: { phone: typedPhone, status: { not: "ARCHIVED" } }, select: { id: true, name: true, phone: true, status: true } })
      : null;
  if (input.customerId && (!customer || customer.status === "ARCHIVED")) throw new AdminFormError("NOT_FOUND", "Không tìm thấy khách hàng.");
  const customerName = (input.customerName.trim() || customer?.name || "").slice(0, 120);
  const phone = (input.phone?.trim() || customer?.phone || "").replace(/[^\d+]/g, "").slice(0, 20) || null;
  if (!customerName) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên khách đặt phòng.");
  if (!phone) throw new AdminFormError("VALIDATION_ERROR", "Nhập số điện thoại khách để liên hệ.");
  const start = input.checkInAt.getTime();
  const end = input.checkOutAt.getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) throw new AdminFormError("VALIDATION_ERROR", "Giờ nhận, giờ trả phòng không hợp lệ.");
  if (end <= start) throw new AdminFormError("VALIDATION_ERROR", "Giờ trả phòng phải sau giờ nhận phòng.");
  if (end - start > MAX_STAY_MS) throw new AdminFormError("VALIDATION_ERROR", "Mỗi lượt đặt tối đa 90 ngày.");
  if (input.adults < 1) throw new AdminFormError("VALIDATION_ERROR", "Cần ít nhất 1 người lớn.");

  const current = input.id ? await tx.roomBooking.findUnique({ where: { id: input.id } }) : null;
  if (input.id && !current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt phòng.");
  if (current && current.status !== "BOOKED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ sửa được đặt phòng chưa nhận phòng.");
  if (!current && end < Date.now()) throw new AdminFormError("VALIDATION_ERROR", "Giờ trả phòng đã qua.");

  // Lock every room type touched so two receptionists cannot sell the last room twice.
  for (const typeId of [...new Set([input.roomTypeId, current?.roomTypeId].filter(Boolean) as string[])].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`roomtype:${typeId}`}))`;
  const type = await tx.roomType.findUnique({ where: { id: input.roomTypeId } });
  if (!type || type.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Hạng phòng không còn kinh doanh.");
  if (input.adults > type.maxAdults || input.children > type.maxChildren) throw new AdminFormError("VALIDATION_ERROR", `${type.name} tối đa ${type.maxAdults} người lớn, ${type.maxChildren} trẻ em.`);
  const room = input.roomId ? await tx.room.findUnique({ where: { id: input.roomId } }) : null;
  if (input.roomId && (!room || room.status !== "ACTIVE")) throw new AdminFormError("NOT_FOUND", "Phòng không còn sử dụng.");
  if (room && room.roomTypeId !== type.id) throw new AdminFormError("VALIDATION_ERROR", `${room.name} không thuộc hạng ${type.name}.`);

  const others = await overlapping(tx, input.checkInAt, input.checkOutAt, { roomTypeId: type.id, ...(current ? { id: { not: current.id } } : {}) });
  const roomClash = room ? others.find((other) => other.roomId === room.id) : null;
  if (room && roomClash) throw new AdminFormError("BUSINESS_RULE_ERROR", `${room.name} đã có khách ${roomClash.customerName} đặt (${roomClash.code}, nhận ${timeText(roomClash.checkInAt)}).`);
  const total = await tx.room.count({ where: { roomTypeId: type.id, status: "ACTIVE" } });
  if (others.length + 1 > total) throw new AdminFormError("BUSINESS_RULE_ERROR", `Hết phòng ${type.name} trong khung giờ này (${total} phòng, đã đặt ${others.length}).`);

  const estimate = estimateStay({
    standardAdults: type.standardAdults, standardChildren: type.standardChildren,
    priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour),
    extraAdultPrice: Number(type.extraAdultPrice), extraChildPrice: Number(type.extraChildPrice),
  }, input.stayType, input.checkInAt, input.checkOutAt, input.adults, input.children);
  const data = {
    customerId: customer?.id ?? null,
    customerName,
    phone,
    channel: input.channel.trim().slice(0, 60) || BOOKING_CHANNELS[0],
    roomTypeId: type.id,
    roomId: room?.id ?? null,
    stayType: input.stayType,
    checkInAt: input.checkInAt,
    checkOutAt: input.checkOutAt,
    adults: input.adults,
    children: input.children,
    estimatedAmount: estimate.total,
    note: input.note?.trim().slice(0, 300) || null,
    branchId: room?.branchId ?? type.branchId ?? current?.branchId ?? input.branchId,
  };
  const row = current
    ? await tx.roomBooking.update({ where: { id: current.id }, data })
    : await tx.roomBooking.create({ data: { ...data, code: bookingCode(), createdById: userId } });
  await tx.activityLog.create({ data: { userId, action: current ? "UPDATE" : "CREATE", entityType: "RoomBooking", entityId: row.id, description: `${current ? "Sửa" : "Thêm"} đặt phòng ${row.code}: ${customerName} ${phone}, ${type.name}${room ? ` (${room.name})` : " (chưa xếp phòng)"}, ${timeText(input.checkInAt)} → ${timeText(input.checkOutAt)}, dự kiến ${money(estimate.total)}đ`.slice(0, 1000) } });
  if (!current && input.deposit && input.deposit.amount > 0) await collectBookingDeposit(tx, row.id, input.deposit.amount, input.deposit.fund, userId);
  return { id: row.id, code: row.code, estimatedAmount: estimate.total };
}

async function lockBooking(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "RoomBooking" WHERE id = ${id} FOR UPDATE`;
  const current = await tx.roomBooking.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt phòng.");
  return current;
}

/** Thu cọc: lập phiếu thu vào sổ quỹ, giữ cọc đến khi trả phòng hoặc hủy. */
export async function collectBookingDeposit(tx: Prisma.TransactionClient, id: string, amount: number, fund: CashFund, userId: string) {
  const current = await lockBooking(tx, id);
  if (!ACTIVE_BOOKING.includes(current.status as (typeof ACTIVE_BOOKING)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ thu cọc cho đặt phòng chưa trả phòng, chưa hủy.");
  if (current.depositStatus !== "NONE") throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt phòng này đã thu cọc.");
  const value = Math.round(amount);
  if (!(value > 0)) throw new AdminFormError("VALIDATION_ERROR", "Tiền cọc phải lớn hơn 0.");
  const voucher = await createCashVoucher(tx, { type: "RECEIPT", fund, category: ROOM_DEPOSIT_RECEIPT_CATEGORY, amount: value, partnerName: current.customerName, note: `Cọc đặt phòng ${current.code}`, occurredAt: null }, userId, { customerId: current.customerId, branchId: current.branchId });
  await tx.roomBooking.update({ where: { id }, data: { depositAmount: value, depositFund: fund, depositStatus: "HELD", depositVoucherId: voucher.id } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomBooking", entityId: id, description: `Thu cọc ${money(value)}đ đặt phòng ${current.code} (${current.customerName}), phiếu ${voucher.code}` } });
  return { id, voucherCode: voucher.code };
}

/** Hủy hoặc ghi nhận khách không đến. Cọc đang giữ phải chọn hoàn (lập phiếu chi) hoặc giữ (khách mất cọc). */
export async function closeBooking(tx: Prisma.TransactionClient, id: string, status: "CANCELLED" | "NO_SHOW", reason: string | null, deposit: "REFUND" | "FORFEIT" | null, userId: string) {
  const current = await lockBooking(tx, id);
  if (current.status !== "BOOKED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ hủy được đặt phòng chưa nhận phòng.");
  const held = current.depositStatus === "HELD";
  if (held && !deposit) throw new AdminFormError("VALIDATION_ERROR", "Chọn hoàn cọc hoặc giữ cọc.");
  const amount = Number(current.depositAmount);
  if (held && deposit === "REFUND") {
    await createCashVoucher(tx, { type: "PAYMENT", fund: current.depositFund || "CASH", category: ROOM_DEPOSIT_REFUND_CATEGORY, amount, partnerName: current.customerName, note: `Hoàn cọc đặt phòng ${current.code}`, occurredAt: null }, userId, { customerId: current.customerId, branchId: current.branchId });
  }
  await tx.roomBooking.update({
    where: { id },
    data: { status, cancelReason: reason?.trim().slice(0, 200) || null, ...(held ? { depositStatus: deposit === "REFUND" ? "REFUNDED" : "FORFEITED", depositSettledAt: new Date() } : {}) },
  });
  const depositText = held ? `, ${deposit === "REFUND" ? "hoàn cọc" : "khách mất cọc"} ${money(amount)}đ` : "";
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomBooking", entityId: id, description: `${status === "CANCELLED" ? "Hủy" : "Khách không đến"} đặt phòng ${current.code} (${current.customerName})${reason ? `: ${reason}` : ""}${depositText}`.slice(0, 1000) } });
  return { id };
}
