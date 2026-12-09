import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import type { CashFund } from "@/generated/prisma/client";
import { createCashVoucher } from "@/server/services/cash-book-service";
import { openTab } from "@/server/services/table-service";

type Db = Pick<Prisma.TransactionClient, "reservation" | "notification">;

export const RESERVATION_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ xếp bàn",
  CONFIRMED: "Đã xếp bàn",
  ARRIVED: "Đã nhận bàn",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Khách không đến",
};
/** Đặt bàn còn hiệu lực (giữ bàn). */
export const ACTIVE_RESERVATION = ["PENDING", "CONFIRMED"] as const;
/** Nhắc lễ tân trước giờ khách đến. */
export const REMIND_BEFORE_MIN = 30;

function reservationCode() {
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString();
  return `DB${now.slice(2, 4)}${now.slice(5, 7)}${now.slice(8, 10)}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

const timeText = (date: Date) => {
  const local = new Date(date.getTime() + 7 * 3_600_000).toISOString();
  return `${local.slice(11, 16)} ngày ${local.slice(8, 10)}/${local.slice(5, 7)}`;
};

export type ReservationInput = {
  id: string | null;
  customerId: string | null;
  customerName: string;
  phone: string | null;
  guests: number;
  arriveAt: Date;
  durationMin: number;
  tableIds: string[];
  note: string | null;
  branchId: string | null;
};

/** Bàn đã có đặt bàn khác trùng khung giờ (giữ bàn từ giờ đến tới hết thời lượng). */
async function conflicts(tx: Prisma.TransactionClient, tableIds: string[], start: Date, end: Date, exceptId: string | null) {
  if (!tableIds.length) return [];
  const others = await tx.reservation.findMany({
    where: {
      status: { in: [...ACTIVE_RESERVATION] },
      id: exceptId ? { not: exceptId } : undefined,
      tables: { some: { id: { in: tableIds } } },
      // Coarse window first; exact overlap below uses each booking's own duration.
      arriveAt: { lt: end, gt: new Date(start.getTime() - 24 * 3_600_000) },
    },
    include: { tables: { select: { id: true, name: true } } },
  });
  return others.filter((other) => other.arriveAt.getTime() + other.durationMin * 60_000 > start.getTime());
}

/** Thêm/sửa đặt bàn. Có bàn = Đã xếp bàn, chưa có bàn = Chờ xếp bàn. */
export async function saveReservation(tx: Prisma.TransactionClient, input: ReservationInput, userId: string) {
  const typedPhone = input.phone?.replace(/[^\d+]/g, "") || "";
  // Link an existing customer by phone so the booking shows on their history.
  const customer = input.customerId
    ? await tx.customer.findUnique({ where: { id: input.customerId }, select: { id: true, name: true, phone: true, status: true } })
    : typedPhone
      ? await tx.customer.findFirst({ where: { phone: typedPhone, status: { not: "ARCHIVED" } }, select: { id: true, name: true, phone: true, status: true } })
      : null;
  if (input.customerId && (!customer || customer.status === "ARCHIVED")) throw new AdminFormError("NOT_FOUND", "Không tìm thấy khách hàng.");
  const customerName = (input.customerName.trim() || customer?.name || "").slice(0, 120);
  const phone = (input.phone?.trim() || customer?.phone || "").replace(/[^\d+]/g, "").slice(0, 20) || null;
  if (!customerName) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên khách đặt bàn.");
  if (!phone) throw new AdminFormError("VALIDATION_ERROR", "Nhập số điện thoại khách để liên hệ.");
  if (!Number.isInteger(input.guests) || input.guests < 1 || input.guests > 500) throw new AdminFormError("VALIDATION_ERROR", "Số khách từ 1 đến 500.");
  if (!Number.isInteger(input.durationMin) || input.durationMin < 15 || input.durationMin > 24 * 60) throw new AdminFormError("VALIDATION_ERROR", "Thời gian giữ bàn từ 15 phút đến 24 giờ.");
  if (Number.isNaN(input.arriveAt.getTime())) throw new AdminFormError("VALIDATION_ERROR", "Giờ đến không hợp lệ.");
  const current = input.id ? await tx.reservation.findUnique({ where: { id: input.id } }) : null;
  if (input.id && !current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt bàn.");
  if (current && !ACTIVE_RESERVATION.includes(current.status as (typeof ACTIVE_RESERVATION)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn đã nhận bàn hoặc đã hủy, không sửa được.");
  if (!current && input.arriveAt.getTime() < Date.now() - 15 * 60_000) throw new AdminFormError("VALIDATION_ERROR", "Giờ đến đã qua.");

  const tableIds = [...new Set(input.tableIds)];
  if (tableIds.length > 20) throw new AdminFormError("VALIDATION_ERROR", "Tối đa 20 bàn cho một lượt đặt.");
  // Lock the tables so two receptionists cannot book the same slot at once.
  for (const id of [...tableIds].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`table:${id}`}))`;
  const tables = tableIds.length ? await tx.diningTable.findMany({ where: { id: { in: tableIds }, status: "ACTIVE" }, select: { id: true, name: true, branchId: true } }) : [];
  if (tables.length !== tableIds.length) throw new AdminFormError("NOT_FOUND", "Có bàn không còn sử dụng.");
  const branchId = input.branchId ?? tables[0]?.branchId ?? current?.branchId ?? null;
  if (tables.some((table) => table.branchId && branchId && table.branchId !== branchId)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Các bàn phải cùng chi nhánh.");
  const end = new Date(input.arriveAt.getTime() + input.durationMin * 60_000);
  const clash = await conflicts(tx, tableIds, input.arriveAt, end, input.id);
  if (clash.length) {
    const other = clash[0];
    const names = other.tables.filter((table) => tableIds.includes(table.id)).map((table) => table.name).join(", ");
    throw new AdminFormError("BUSINESS_RULE_ERROR", `${names} đã có khách ${other.customerName} đặt lúc ${timeText(other.arriveAt)}.`);
  }

  const data = {
    customerId: customer?.id ?? null,
    customerName,
    phone,
    guests: input.guests,
    arriveAt: input.arriveAt,
    durationMin: input.durationMin,
    note: input.note?.trim().slice(0, 300) || null,
    branchId,
    status: tables.length ? ("CONFIRMED" as const) : ("PENDING" as const),
    // A new time means a new reminder.
    ...(current && current.arriveAt.getTime() !== input.arriveAt.getTime() ? { remindedAt: null } : {}),
  };
  const row = current
    ? await tx.reservation.update({ where: { id: current.id }, data: { ...data, tables: { set: tableIds.map((id) => ({ id })) } } })
    : await tx.reservation.create({ data: { ...data, code: reservationCode(), createdById: userId, tables: { connect: tableIds.map((id) => ({ id })) } } });
  const tableText = tables.map((table) => table.name).join(", ") || "chưa xếp bàn";
  await tx.activityLog.create({ data: { userId, action: current ? "UPDATE" : "CREATE", entityType: "Reservation", entityId: row.id, description: `${current ? "Sửa" : "Thêm"} đặt bàn ${row.code}: ${customerName} ${phone}, ${input.guests} khách, ${timeText(input.arriveAt)}, ${tableText}`.slice(0, 1000) } });
  return { id: row.id, code: row.code };
}

/* ------------------------------------------------------------------ */
/* Tiền cọc                                                            */
/* ------------------------------------------------------------------ */

/** Danh mục phiếu thu/chi của tiền cọc (báo cáo tài chính không tính là thu nhập/chi phí). */
export const DEPOSIT_RECEIPT_CATEGORY = "Thu tiền cọc đặt bàn";
export const DEPOSIT_REFUND_CATEGORY = "Hoàn cọc đặt bàn";
export const DEPOSIT_STATUS_LABELS: Record<string, string> = { NONE: "", HELD: "Đang giữ cọc", APPLIED: "Đã trừ vào hóa đơn", REFUNDED: "Đã hoàn cọc", FORFEITED: "Khách mất cọc" };
export type DepositSettlement = "REFUND" | "FORFEIT";

const money = (value: number) => value.toLocaleString("vi-VN");

async function lockReservation(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Reservation" WHERE id = ${id} FOR UPDATE`;
  const current = await tx.reservation.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt bàn.");
  return current;
}

/** Thu cọc cho đặt bàn còn hiệu lực: lập phiếu thu vào sổ quỹ, giữ cọc đến khi khách đến hoặc hủy. */
export async function collectDeposit(tx: Prisma.TransactionClient, id: string, amount: number, fund: CashFund, userId: string) {
  const current = await lockReservation(tx, id);
  if (!ACTIVE_RESERVATION.includes(current.status as (typeof ACTIVE_RESERVATION)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ thu cọc cho đặt bàn chưa nhận bàn, chưa hủy.");
  if (current.depositStatus !== "NONE") throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn này đã thu cọc.");
  const value = Math.round(amount);
  if (!(value > 0)) throw new AdminFormError("VALIDATION_ERROR", "Tiền cọc phải lớn hơn 0.");
  const voucher = await createCashVoucher(tx, { type: "RECEIPT", fund, category: DEPOSIT_RECEIPT_CATEGORY, amount: value, partnerName: current.customerName, note: `Cọc đặt bàn ${current.code}`, occurredAt: null }, userId, { customerId: current.customerId, branchId: current.branchId });
  await tx.reservation.update({ where: { id }, data: { depositAmount: value, depositFund: fund, depositStatus: "HELD", depositVoucherId: voucher.id } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Reservation", entityId: id, description: `Thu cọc ${money(value)}đ đặt bàn ${current.code} (${current.customerName}), phiếu ${voucher.code}` } });
  return { id, voucherCode: voucher.code };
}

/** Hoàn cọc (lập phiếu chi) hoặc giữ cọc khi khách hủy/không đến. */
async function settleDeposit(tx: Prisma.TransactionClient, current: { id: string; code: string; customerName: string; customerId: string | null; branchId: string | null; depositAmount: Prisma.Decimal; depositFund: CashFund | null }, action: DepositSettlement, userId: string) {
  const amount = Number(current.depositAmount);
  if (action === "REFUND") {
    await createCashVoucher(tx, { type: "PAYMENT", fund: current.depositFund || "CASH", category: DEPOSIT_REFUND_CATEGORY, amount, partnerName: current.customerName, note: `Hoàn cọc đặt bàn ${current.code}`, occurredAt: null }, userId, { customerId: current.customerId, branchId: current.branchId });
  }
  await tx.reservation.update({ where: { id: current.id }, data: { depositStatus: action === "REFUND" ? "REFUNDED" : "FORFEITED", depositSettledAt: new Date() } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Reservation", entityId: current.id, description: `${action === "REFUND" ? "Hoàn cọc" : "Khách mất cọc"} ${money(amount)}đ đặt bàn ${current.code} (${current.customerName})` } });
}

/**
 * Trừ tiền cọc vào hóa đơn khi thanh toán bàn (gọi trong payTab trước khi tạo đơn).
 * Trả về số cọc đang giữ của đặt bàn gắn với phiếu gọi món, 0 nếu không có.
 */
export async function heldDepositForTab(tx: Prisma.TransactionClient, tabId: string) {
  const reservation = await tx.reservation.findFirst({ where: { tableOrderId: tabId, depositStatus: "HELD" }, select: { id: true } });
  if (!reservation) return null;
  return lockReservation(tx, reservation.id);
}

/** Sau khi tạo đơn: đánh dấu cọc đã trừ; phần cọc lớn hơn hóa đơn được hoàn lại cho khách. */
export async function applyDepositToOrder(tx: Prisma.TransactionClient, reservation: { id: string; code: string; customerName: string; customerId: string | null; branchId: string | null; depositAmount: Prisma.Decimal; depositFund: CashFund | null }, order: { orderId: string; orderCode: string; prepaid: number }, userId: string) {
  const excess = Number(reservation.depositAmount) - order.prepaid;
  if (excess > 0) {
    await createCashVoucher(tx, { type: "PAYMENT", fund: reservation.depositFund || "CASH", category: DEPOSIT_REFUND_CATEGORY, amount: excess, partnerName: reservation.customerName, note: `Hoàn phần cọc dư đặt bàn ${reservation.code} (đơn ${order.orderCode})`, occurredAt: null }, userId, { customerId: reservation.customerId, branchId: reservation.branchId });
  }
  await tx.reservation.update({ where: { id: reservation.id }, data: { depositStatus: "APPLIED", depositSettledAt: new Date(), depositOrderId: order.orderId } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Reservation", entityId: reservation.id, description: `Trừ cọc ${money(order.prepaid)}đ vào đơn ${order.orderCode} (đặt bàn ${reservation.code})${excess > 0 ? `, hoàn phần dư ${money(excess)}đ` : ""}` } });
  return { excess: Math.max(0, excess) };
}

/** Đặt bàn đã nhận bàn nhưng phiếu gọi món bị hủy (không thanh toán): xử lý cọc còn giữ. */
export async function settleArrivedDeposit(tx: Prisma.TransactionClient, id: string, action: DepositSettlement, userId: string) {
  const current = await lockReservation(tx, id);
  if (current.depositStatus !== "HELD") throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn không còn tiền cọc đang giữ.");
  if (ACTIVE_RESERVATION.includes(current.status as (typeof ACTIVE_RESERVATION)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn còn hiệu lực: cọc sẽ được trừ khi thanh toán, hoặc xử lý khi hủy.");
  const tab = current.tableOrderId ? await tx.tableOrder.findUnique({ where: { id: current.tableOrderId }, select: { status: true } }) : null;
  if (tab?.status === "OPEN") throw new AdminFormError("BUSINESS_RULE_ERROR", "Bàn của khách đang mở: cọc sẽ được trừ khi thanh toán.");
  await settleDeposit(tx, current, action, userId);
  return { id };
}

/** Hủy đặt bàn hoặc đánh dấu khách không đến. Đặt bàn có cọc phải chọn hoàn cọc hoặc giữ cọc. */
export async function closeReservation(tx: Prisma.TransactionClient, id: string, status: "CANCELLED" | "NO_SHOW", reason: string | null, userId: string, deposit: DepositSettlement | null = null) {
  const current = await lockReservation(tx, id);
  if (!ACTIVE_RESERVATION.includes(current.status as (typeof ACTIVE_RESERVATION)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn đã nhận bàn hoặc đã hủy.");
  if (status === "NO_SHOW" && current.arriveAt.getTime() > Date.now()) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa đến giờ hẹn, chưa thể đánh dấu khách không đến.");
  if (current.depositStatus === "HELD") {
    if (!deposit) throw new AdminFormError("VALIDATION_ERROR", `Đặt bàn đã cọc ${money(Number(current.depositAmount))}đ: chọn hoàn cọc hoặc giữ cọc.`);
    await settleDeposit(tx, current, deposit, userId);
  }
  await tx.reservation.update({ where: { id }, data: { status, cancelReason: reason?.trim().slice(0, 200) || null } });
  await tx.activityLog.create({ data: { userId, action: "CANCEL", entityType: "Reservation", entityId: id, description: `${status === "CANCELLED" ? "Hủy" : "Khách không đến"} đặt bàn ${current.code} (${current.customerName})${reason ? `: ${reason}` : ""}`.slice(0, 1000) } });
  return { id };
}

/** Khách đến: nhận bàn, mở phiếu gọi món ở bàn đã xếp (hoặc bàn chọn lúc nhận). */
export async function arriveReservation(tx: Prisma.TransactionClient, id: string, tableId: string | null, userId: string) {
  const current = await tx.reservation.findUnique({ where: { id }, include: { tables: { select: { id: true, name: true } } } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt bàn.");
  if (!ACTIVE_RESERVATION.includes(current.status as (typeof ACTIVE_RESERVATION)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn đã nhận bàn hoặc đã hủy.");
  const targetId = tableId || current.tables[0]?.id;
  if (!targetId) throw new AdminFormError("VALIDATION_ERROR", "Chọn bàn để nhận.");
  const busy = await tx.tableOrder.findFirst({ where: { tableId: targetId, status: "OPEN" }, select: { id: true } });
  if (busy) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bàn đang có khách. Chọn bàn khác hoặc thanh toán bàn trước.");
  const tab = await openTab(tx, targetId, { guests: current.guests, note: [`Đặt bàn ${current.code}: ${current.customerName} ${current.phone || ""}`.trim(), current.note].filter(Boolean).join(" · ").slice(0, 200) }, userId);
  const tables = current.tables.some((table) => table.id === targetId) ? undefined : { connect: [{ id: targetId }] };
  await tx.reservation.update({ where: { id }, data: { status: "ARRIVED", arrivedAt: new Date(), tableOrderId: tab.id, tables } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Reservation", entityId: id, description: `Nhận bàn ${current.code} (${current.customerName}, ${current.guests} khách)` } });
  return { id, tabId: tab.id, tableId: targetId };
}

/**
 * Nhắc lễ tân: tạo thông báo một lần cho mỗi đặt bàn sắp đến (trong REMIND_BEFORE_MIN phút).
 * Gọi khi mở trang lễ tân/phòng bàn, không cần tác vụ nền.
 */
export async function remindUpcomingReservations(db: Db, now = new Date()) {
  const due = await db.reservation.findMany({
    where: { status: { in: [...ACTIVE_RESERVATION] }, remindedAt: null, arriveAt: { lte: new Date(now.getTime() + REMIND_BEFORE_MIN * 60_000), gte: new Date(now.getTime() - 60 * 60_000) } },
    include: { tables: { select: { name: true } } },
    take: 50,
  });
  let created = 0;
  for (const row of due) {
    // Claim first so two page loads do not both notify.
    const claimed = await db.reservation.updateMany({ where: { id: row.id, remindedAt: null }, data: { remindedAt: now } });
    if (!claimed.count) continue;
    const tables = row.tables.map((table) => table.name).join(", ") || "chưa xếp bàn";
    await db.notification.create({ data: { level: "INFO", title: `Khách đặt bàn sắp đến ${timeText(row.arriveAt)}`, message: `${row.customerName} ${row.phone || ""} · ${row.guests} khách · ${tables}`.slice(0, 500), entityType: "Reservation", entityId: row.id } });
    created += 1;
  }
  return created;
}
