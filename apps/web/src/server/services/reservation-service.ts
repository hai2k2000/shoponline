import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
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

/** Hủy đặt bàn hoặc đánh dấu khách không đến. */
export async function closeReservation(tx: Prisma.TransactionClient, id: string, status: "CANCELLED" | "NO_SHOW", reason: string | null, userId: string) {
  const current = await tx.reservation.findUnique({ where: { id } });
  if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt bàn.");
  if (!ACTIVE_RESERVATION.includes(current.status as (typeof ACTIVE_RESERVATION)[number])) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt bàn đã nhận bàn hoặc đã hủy.");
  if (status === "NO_SHOW" && current.arriveAt.getTime() > Date.now()) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chưa đến giờ hẹn, chưa thể đánh dấu khách không đến.");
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
