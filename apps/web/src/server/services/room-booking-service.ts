import type { CashFund, Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { checkoutCharge, estimateStay, type RoomRate, type StayType } from "@/lib/room-pricing";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { createPosSale, type PosPaymentMethod } from "@/server/services/pos-service";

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

const isoDate = (value: Date | null) => (value ? new Date(value.getTime() + 7 * 3_600_000).toISOString().slice(0, 10) : null);

/** Bảng giá linh hoạt đang áp dụng cho một hạng phòng (hoặc mọi hạng phòng, theo mã hạng). */
export async function roomRates(db: Pick<Prisma.TransactionClient, "roomPriceBookItem">, roomTypeId?: string) {
  const items = await db.roomPriceBookItem.findMany({ where: { ...(roomTypeId ? { roomTypeId } : {}), book: { status: "ACTIVE" } }, include: { book: true }, orderBy: { book: { createdAt: "asc" } } });
  return items.map((item) => ({
    roomTypeId: item.roomTypeId,
    weekdays: item.book.weekdays ? item.book.weekdays.split(",").map(Number) : [],
    from: isoDate(item.book.startDate),
    to: isoDate(item.book.endDate),
    priority: item.book.priority,
    night: item.priceNight == null ? null : Number(item.priceNight),
    session: item.priceSession == null ? null : Number(item.priceSession),
    hour: item.priceHour == null ? null : Number(item.priceHour),
  })) satisfies Array<RoomRate & { roomTypeId: string }>;
}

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
/** userId null: khách tự đặt trên trang công khai. */
export async function saveBooking(tx: Prisma.TransactionClient, input: BookingInput, userId: string | null) {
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

  const estimate = estimateStay({ ...roomTypePrices(type), rates: await roomRates(tx, type.id) }, input.stayType, input.checkInAt, input.checkOutAt, input.adults, input.children);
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
  if (!current && userId && input.deposit && input.deposit.amount > 0) await collectBookingDeposit(tx, row.id, input.deposit.amount, input.deposit.fund, userId);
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

/* ------------------------------------------------------------------ */
/* Nhận phòng, dịch vụ trong phòng, trả phòng                            */
/* ------------------------------------------------------------------ */

/** Mã hàng dịch vụ dùng để ghi tiền phòng, phụ thu vào hóa đơn (ẩn khỏi màn thu ngân). */
export const ROOM_PRODUCT_PREFIX = "ROOM-";
const SURCHARGE_SKU = `${ROOM_PRODUCT_PREFIX}SURCHARGE`;

async function serviceProduct(tx: Prisma.TransactionClient, sku: string, name: string, unit: string) {
  const found = await tx.product.findUnique({ where: { sku } });
  if (found) return found.name === name && found.status !== "ARCHIVED" && found.status !== "DRAFT" ? found : tx.product.update({ where: { id: found.id }, data: { name, status: "HIDDEN" } });
  return tx.product.create({ data: { sku, slug: sku.toLowerCase(), name, unit, productType: "SERVICE", status: "HIDDEN", salePrice: 0, costPrice: 0 } });
}

const roomTypePrices = (type: { standardAdults: number; standardChildren: number; priceNight: Prisma.Decimal; priceSession: Prisma.Decimal; priceHour: Prisma.Decimal; extraAdultPrice: Prisma.Decimal; extraChildPrice: Prisma.Decimal; extraHourPrice: Prisma.Decimal }) => ({
  standardAdults: type.standardAdults, standardChildren: type.standardChildren,
  priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour),
  extraAdultPrice: Number(type.extraAdultPrice), extraChildPrice: Number(type.extraChildPrice), extraHourPrice: Number(type.extraHourPrice),
});

/** Nhận phòng: cần đã xếp phòng (hoặc chọn phòng lúc nhận), phòng không có khách khác đang ở hay đặt chồng giờ. */
export async function checkInBooking(tx: Prisma.TransactionClient, id: string, roomId: string | null, userId: string) {
  const current = await lockBooking(tx, id);
  if (current.status !== "BOOKED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ nhận phòng cho đặt phòng đang chờ nhận.");
  const now = new Date();
  if (current.checkOutAt <= now) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đã quá giờ trả phòng đã đặt. Sửa giờ trả phòng trước khi nhận phòng.");
  const targetId = roomId || current.roomId;
  if (!targetId) throw new AdminFormError("VALIDATION_ERROR", "Chọn phòng cho khách trước khi nhận phòng.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`roomtype:${current.roomTypeId}`}))`;
  const room = await tx.room.findUnique({ where: { id: targetId } });
  if (!room || room.status !== "ACTIVE") throw new AdminFormError("NOT_FOUND", "Phòng không còn sử dụng.");
  if (room.roomTypeId !== current.roomTypeId) throw new AdminFormError("VALIDATION_ERROR", "Phòng phải cùng hạng phòng đã đặt.");
  const start = now < current.checkInAt ? now : current.checkInAt;
  const clash = await tx.roomBooking.findFirst({
    where: { id: { not: id }, roomId: room.id, OR: [{ status: "CHECKED_IN" }, { status: "BOOKED", checkInAt: { lt: current.checkOutAt }, checkOutAt: { gt: start } }] },
    select: { code: true, customerName: true, status: true },
  });
  if (clash) throw new AdminFormError("BUSINESS_RULE_ERROR", `${room.name} ${clash.status === "CHECKED_IN" ? "đang có khách" : "đã được đặt"} (${clash.customerName}, ${clash.code}).`);
  await tx.roomBooking.update({ where: { id }, data: { status: "CHECKED_IN", checkedInAt: now, roomId: room.id } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomBooking", entityId: id, description: `Nhận phòng ${room.name}: ${current.code} (${current.customerName})${room.cleanStatus === "DIRTY" ? ", phòng chưa dọn" : ""}` } });
  return { id, roomName: room.name, dirty: room.cleanStatus === "DIRTY" };
}

async function stayingBooking(tx: Prisma.TransactionClient, id: string) {
  const current = await lockBooking(tx, id);
  if (current.status !== "CHECKED_IN") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ thêm dịch vụ cho phòng đang có khách ở.");
  return current;
}

/** Thêm dịch vụ / minibar vào phòng đang ở. Giá chốt lúc thêm; cùng hàng, cùng đơn vị thì cộng dồn. */
export async function addStayItem(tx: Prisma.TransactionClient, bookingId: string, input: { productId: string; unitId: string | null; quantity: number }, userId: string) {
  const booking = await stayingBooking(tx, bookingId);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 1000) throw new AdminFormError("VALIDATION_ERROR", "Số lượng không hợp lệ.");
  const product = await tx.product.findUnique({ where: { id: input.productId }, include: { units: true } });
  if (!product || product.status === "ARCHIVED" || product.status === "DRAFT" || product.sku.startsWith(ROOM_PRODUCT_PREFIX)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Hàng hóa không còn kinh doanh.");
  const unit = input.unitId ? product.units.find((item) => item.id === input.unitId) : null;
  if (input.unitId && !unit) throw new AdminFormError("BUSINESS_RULE_ERROR", `Đơn vị tính của ${product.name} không còn tồn tại.`);
  const price = unit ? Number(unit.salePrice) : Number(product.promotionPrice || product.salePrice);
  const same = await tx.roomBookingItem.findFirst({ where: { bookingId, productId: product.id, unitId: unit?.id ?? null, price } });
  const item = same
    ? await tx.roomBookingItem.update({ where: { id: same.id }, data: { quantity: same.quantity + input.quantity } })
    : await tx.roomBookingItem.create({ data: { bookingId, productId: product.id, productName: product.name, unitId: unit?.id ?? null, unitName: unit?.name || product.unit, quantity: input.quantity, price, createdById: userId } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomBooking", entityId: bookingId, description: `Thêm ${input.quantity} ${item.unitName} ${product.name} vào ${booking.code} (${booking.customerName})` } });
  return { id: item.id };
}

export async function removeStayItem(tx: Prisma.TransactionClient, itemId: string, userId: string) {
  const item = await tx.roomBookingItem.findUnique({ where: { id: itemId } });
  if (!item) throw new AdminFormError("NOT_FOUND", "Không tìm thấy dịch vụ.");
  const booking = await stayingBooking(tx, item.bookingId);
  await tx.roomBookingItem.delete({ where: { id: itemId } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomBooking", entityId: booking.id, description: `Bỏ ${item.quantity} ${item.unitName} ${item.productName} khỏi ${booking.code} (${booking.customerName})` } });
  return { id: itemId };
}

export type CheckoutInput = { paymentMethod: PosPaymentMethod; discount: number; amountPaid: number | null; cashReceived: number | null; splits?: Array<{ method: PosPaymentMethod; amount: number }> | null; reference: string | null; branchId: string | null };

/**
 * Trả phòng: lập hóa đơn (tiền phòng, phụ thu quá giờ / thêm người, dịch vụ), trừ cọc đang giữ (hoàn phần dư),
 * phòng chuyển sang Chưa dọn.
 */
export async function checkOutBooking(tx: Prisma.TransactionClient, id: string, input: CheckoutInput, userId: string) {
  const booking = await stayingBooking(tx, id);
  const [type, room, items] = await Promise.all([
    tx.roomType.findUniqueOrThrow({ where: { id: booking.roomTypeId } }),
    booking.roomId ? tx.room.findUnique({ where: { id: booking.roomId } }) : null,
    tx.roomBookingItem.findMany({ where: { bookingId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  const now = new Date();
  const charge = checkoutCharge({ ...roomTypePrices(type), rates: await roomRates(tx, type.id) }, booking, now);
  const roomProduct = await serviceProduct(tx, `${ROOM_PRODUCT_PREFIX}${type.id}`, `Tiền phòng ${type.name}`, "Lượt");
  const lines: Array<{ productId: string; unitId?: string | null; quantity: number; price: number; note: string | null }> = [
    { productId: roomProduct.id, quantity: 1, price: charge.base, note: `${room?.name || type.name}: ${charge.priceText}` },
  ];
  const surcharge = charge.extra + charge.lateFee;
  if (surcharge > 0) {
    const product = await serviceProduct(tx, SURCHARGE_SKU, "Phụ thu lưu trú", "Lần");
    const parts = [charge.lateHours ? `quá giờ ${charge.lateHours} giờ ${money(charge.lateFee)}` : "", charge.extra ? `thêm người ${money(charge.extra)}` : ""].filter(Boolean);
    lines.push({ productId: product.id, quantity: 1, price: surcharge, note: `Phụ thu ${parts.join(", ")}` });
  }
  for (const item of items) lines.push({ productId: item.productId, unitId: item.unitId, quantity: item.quantity, price: Number(item.price), note: null });
  const deposit = booking.depositStatus === "HELD" ? Number(booking.depositAmount) : 0;
  const sale = await createPosSale(tx, {
    items: lines,
    prepaid: deposit,
    prepaidNote: `Trừ tiền cọc đặt phòng ${booking.code}`,
    customerId: booking.customerId,
    surchargeIds: [],
    discount: input.discount,
    paymentMethod: input.paymentMethod,
    amountPaid: input.amountPaid,
    cashReceived: input.cashReceived,
    splits: input.splits,
    reference: input.reference,
    note: `${room?.name || type.name} (${booking.code}) · ${booking.customerName}`,
    branchId: input.branchId,
    fixedBranchId: booking.branchId,
  }, userId);
  let depositRefund = 0;
  if (deposit > 0) {
    depositRefund = Math.max(0, deposit - sale.prepaid);
    if (depositRefund > 0) await createCashVoucher(tx, { type: "PAYMENT", fund: booking.depositFund || "CASH", category: ROOM_DEPOSIT_REFUND_CATEGORY, amount: depositRefund, partnerName: booking.customerName, note: `Hoàn phần cọc dư đặt phòng ${booking.code} (đơn ${sale.orderCode})`, occurredAt: null }, userId, { customerId: booking.customerId, branchId: booking.branchId });
  }
  await tx.roomBooking.update({ where: { id }, data: { status: "CHECKED_OUT", checkedOutAt: now, orderId: sale.orderId, ...(deposit > 0 ? { depositStatus: "APPLIED", depositSettledAt: now } : {}) } });
  if (room) await tx.room.update({ where: { id: room.id }, data: { cleanStatus: "DIRTY" } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomBooking", entityId: id, description: `Trả phòng ${room?.name || ""} ${booking.code} (${booking.customerName}) bằng đơn ${sale.orderCode}: ${money(sale.total)}đ${deposit ? `, trừ cọc ${money(sale.prepaid)}đ` : ""}${depositRefund ? `, hoàn cọc dư ${money(depositRefund)}đ` : ""}`.slice(0, 1000) } });
  return { orderId: sale.orderId, orderCode: sale.orderCode, total: sale.total, prepaid: sale.prepaid, paid: sale.paid, debt: sale.debt, change: sale.change, depositRefund, charge };
}
