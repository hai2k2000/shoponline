/* Homestay: đồng bộ kênh OTA (đẩy phòng trống và giá, nhận / hủy đặt phòng). */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { rateOn } from "@/lib/room-pricing";
import { openSecrets, sealSecrets } from "@/lib/secret-box";
import { OTA_CHANNELS, OTA_PROVIDERS, OTA_SECRET_FIELDS, otaAdapter, type AriRow, type OtaCode, type PulledReservation } from "@/server/integrations/ota";
import { closeBooking, roomRates, saveBooking } from "@/server/services/room-booking-service";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Số ngày phòng trống / giá đẩy lên kênh mỗi lần. */
export const OTA_PUSH_DAYS = 30;

export type OtaChannelInput = {
  code: OtaCode; enabled: boolean; provider: string; propertyId: string | null;
  secrets: Record<string, string | null>;
  maps: Array<{ roomTypeId: string; otaRoomCode: string }>;
};

export async function saveOtaChannel(tx: Prisma.TransactionClient, input: OtaChannelInput, userId: string) {
  if (!OTA_PROVIDERS.some((item) => item.id === input.provider)) throw new AdminFormError("VALIDATION_ERROR", "Kiểu kết nối không hợp lệ.");
  const maps = input.maps.map((item) => ({ roomTypeId: item.roomTypeId, otaRoomCode: item.otaRoomCode.trim() })).filter((item) => item.otaRoomCode);
  if (new Set(maps.map((item) => item.otaRoomCode)).size !== maps.length) throw new AdminFormError("VALIDATION_ERROR", "Mỗi mã phòng trên kênh chỉ ghép với một hạng phòng.");
  if (new Set(maps.map((item) => item.roomTypeId)).size !== maps.length) throw new AdminFormError("VALIDATION_ERROR", "Mỗi hạng phòng chỉ ghép một mã phòng.");
  if (maps.length && (await tx.roomType.count({ where: { id: { in: maps.map((item) => item.roomTypeId) }, status: "ACTIVE" } })) !== maps.length) throw new AdminFormError("VALIDATION_ERROR", "Có hạng phòng không còn kinh doanh.");
  if (input.enabled && !maps.length) throw new AdminFormError("VALIDATION_ERROR", "Ghép ít nhất một hạng phòng trước khi bật kênh.");

  const current = await tx.otaChannel.findUnique({ where: { code: input.code }, include: { roomMaps: true } });
  const secrets: Record<string, string> = { ...(openSecrets(current?.secrets) || {}) };
  const changed: string[] = [];
  for (const field of OTA_SECRET_FIELDS) {
    const value = input.secrets[field.key];
    if (value == null) continue;
    if (value.trim()) secrets[field.key] = value.trim();
    else delete secrets[field.key];
    changed.push(field.label);
  }
  const data = { enabled: input.enabled, provider: input.provider, propertyId: input.propertyId?.trim() || null, secrets: Object.keys(secrets).length ? sealSecrets(secrets) : null };
  const channel = await tx.otaChannel.upsert({ where: { code: input.code }, update: data, create: { code: input.code, name: OTA_CHANNELS[input.code], ...data } });
  // Keep maps whose code is unchanged so their createdAt (and reservation history) stays.
  const keep = new Set(maps.map((item) => `${item.roomTypeId}|${item.otaRoomCode}`));
  await tx.otaRoomMap.deleteMany({ where: { channelId: channel.id, id: { in: (current?.roomMaps || []).filter((item) => !keep.has(`${item.roomTypeId}|${item.otaRoomCode}`)).map((item) => item.id) } } });
  const existing = new Set((current?.roomMaps || []).map((item) => `${item.roomTypeId}|${item.otaRoomCode}`));
  for (const item of maps) if (!existing.has(`${item.roomTypeId}|${item.otaRoomCode}`)) await tx.otaRoomMap.create({ data: { channelId: channel.id, ...item } });
  const parts = [input.enabled ? "bật" : "tắt", `kiểu ${input.provider}`, `${maps.length} hạng phòng ghép`, changed.length ? `đổi ${changed.join(", ").toLowerCase()}` : ""].filter(Boolean);
  await tx.activityLog.create({ data: { userId, action: current ? "UPDATE" : "CREATE", entityType: "OtaChannel", entityId: channel.id, description: `Thiết lập kênh OTA ${channel.name}: ${parts.join(", ")}` } });
  return { id: channel.id };
}

async function loadChannel(db: PrismaClient, code: OtaCode, needEnabled: boolean) {
  const channel = await db.otaChannel.findUnique({ where: { code }, include: { roomMaps: { orderBy: { createdAt: "asc" } } } });
  if (!channel) throw new AdminFormError("BUSINESS_RULE_ERROR", `Lưu thiết lập ${OTA_CHANNELS[code]} trước.`);
  if (needEnabled && !channel.enabled) throw new AdminFormError("BUSINESS_RULE_ERROR", `Kênh ${channel.name} đang tắt.`);
  return channel;
}

/** Chạy một thao tác đồng bộ; lỗi cũng ghi nhật ký rồi báo lại người dùng. */
async function logged<T extends { message: string; status?: string }>(db: PrismaClient, channelId: string, action: string, userId: string, run: () => Promise<T>) {
  try {
    const result = await run();
    await db.otaSyncLog.create({ data: { channelId, action, status: result.status || "SUCCESS", message: result.message, createdById: userId } });
    return result;
  } catch (error) {
    const message = error instanceof AdminFormError ? error.message : "Lỗi không xác định khi đồng bộ.";
    await db.otaSyncLog.create({ data: { channelId, action, status: "FAILED", message, createdById: userId } });
    throw error instanceof AdminFormError ? error : new AdminFormError("BUSINESS_RULE_ERROR", message);
  }
}

export async function testOta(db: PrismaClient, code: OtaCode, userId: string) {
  const channel = await loadChannel(db, code, false);
  return logged(db, channel.id, "TEST", userId, async () => ({ message: await otaAdapter(code, channel.provider).test() }));
}

/** Phòng trống và giá từng đêm trong OTA_PUSH_DAYS ngày tới cho các hạng phòng đã ghép. */
export async function buildAri(db: PrismaClient, maps: Array<{ roomTypeId: string; otaRoomCode: string }>, days = OTA_PUSH_DAYS) {
  const today = Math.floor((Date.now() + 7 * HOUR_MS) / DAY_MS);
  const nightStart = (day: number) => new Date(day * DAY_MS + 7 * HOUR_MS); // 14:00 giờ Việt Nam
  const nightEnd = (day: number) => new Date((day + 1) * DAY_MS + 5 * HOUR_MS); // 12:00 hôm sau
  const rows: AriRow[] = [];
  for (const map of maps) {
    const type = await db.roomType.findUniqueOrThrow({ where: { id: map.roomTypeId } });
    const [rooms, bookings, rates] = await Promise.all([
      db.room.count({ where: { roomTypeId: type.id, status: "ACTIVE" } }),
      db.roomBooking.findMany({ where: { roomTypeId: type.id, status: { in: ["BOOKED", "CHECKED_IN"] }, checkInAt: { lt: nightEnd(today + days - 1) }, checkOutAt: { gt: nightStart(today) } }, select: { checkInAt: true, checkOutAt: true } }),
      roomRates(db, type.id),
    ]);
    const prices = { standardAdults: type.standardAdults, standardChildren: type.standardChildren, priceNight: Number(type.priceNight), priceSession: Number(type.priceSession), priceHour: Number(type.priceHour), extraAdultPrice: 0, extraChildPrice: 0, rates };
    for (let day = today; day < today + days; day++) {
      const taken = bookings.filter((item) => item.checkInAt < nightEnd(day) && item.checkOutAt > nightStart(day)).length;
      const date = new Date(day * DAY_MS).toISOString().slice(0, 10);
      rows.push({ otaRoomCode: map.otaRoomCode, date, available: Math.max(0, rooms - taken), price: rateOn(prices, "NIGHT", date) });
    }
  }
  return rows;
}

export async function pushOta(db: PrismaClient, code: OtaCode, userId: string) {
  const channel = await loadChannel(db, code, true);
  return logged(db, channel.id, "PUSH", userId, async () => {
    const rows = await buildAri(db, channel.roomMaps);
    const { pushed } = await otaAdapter(code, channel.provider).pushAri(rows);
    await db.otaChannel.update({ where: { id: channel.id }, data: { lastPushedAt: new Date() } });
    return { message: `Đã đẩy phòng trống và giá ${OTA_PUSH_DAYS} ngày tới cho ${channel.roomMaps.length} hạng phòng (${pushed} dòng).`, pushed, rows: rows.slice(0, 7) };
  });
}

/** Nhận một đặt phòng từ kênh: tạo đặt phòng, hoặc hủy đặt phòng đã nhận nếu khách hủy trên kênh. */
async function applyReservation(db: PrismaClient, channel: { id: string; name: string; roomMaps: Array<{ roomTypeId: string; otaRoomCode: string }> }, item: PulledReservation, userId: string) {
  const existing = await db.otaReservation.findUnique({ where: { channelId_otaCode: { channelId: channel.id, otaCode: item.otaCode } } });
  const raw = item as unknown as Prisma.InputJsonObject;
  const record = (status: string, bookingId: string | null, error: string | null) =>
    db.otaReservation.upsert({ where: { channelId_otaCode: { channelId: channel.id, otaCode: item.otaCode } }, update: { status, bookingId, error, raw }, create: { channelId: channel.id, otaCode: item.otaCode, status, bookingId, error, raw } });

  if (item.status === "CANCELLED") {
    if (existing?.status === "CANCELLED") return "skipped";
    if (existing?.bookingId) {
      const booking = await db.roomBooking.findUnique({ where: { id: existing.bookingId } });
      if (booking?.status === "BOOKED") {
        await db.$transaction((tx) => closeBooking(tx, booking.id, "CANCELLED", `Khách hủy trên ${channel.name} (mã ${item.otaCode})`, booking.depositStatus === "HELD" ? "REFUND" : null, userId));
      } else if (booking && booking.status !== "CANCELLED") {
        await record("FAILED", booking.id, "Khách hủy trên kênh nhưng đặt phòng đã nhận phòng / trả phòng: lễ tân xử lý tay.");
        return "failed";
      }
    }
    await record("CANCELLED", existing?.bookingId ?? null, null);
    return "cancelled";
  }

  if (existing?.status === "IMPORTED" || existing?.status === "CANCELLED") return "skipped";
  const map = channel.roomMaps.find((row) => row.otaRoomCode === item.otaRoomCode);
  if (!map) {
    await record("FAILED", null, `Mã phòng ${item.otaRoomCode} chưa ghép với hạng phòng nào.`);
    return "failed";
  }
  try {
    const booking = await db.$transaction((tx) => saveBooking(tx, {
      id: null, customerId: null, customerName: item.guestName, phone: item.phone || null, channel: channel.name,
      roomTypeId: map.roomTypeId, roomId: null, stayType: "NIGHT",
      checkInAt: new Date(`${item.checkIn}T14:00:00+07:00`), checkOutAt: new Date(`${item.checkOut}T12:00:00+07:00`),
      adults: Math.max(1, item.adults), children: Math.max(0, item.children),
      note: [`Đặt qua ${channel.name}, mã ${item.otaCode}`, item.amount ? `khách trả trên kênh ${item.amount.toLocaleString("vi-VN")}đ` : "", item.note].filter(Boolean).join(". ").slice(0, 500),
      deposit: null, branchId: null,
    }, userId));
    await record("IMPORTED", booking.id, null);
    return "imported";
  } catch (error) {
    if (!(error instanceof AdminFormError)) throw error;
    await record("FAILED", null, error.message);
    return "failed";
  }
}

/** shortcut: hai lần lấy cùng lúc có thể nhận trùng một đặt phòng; cần chạy tự động theo lịch thì thêm khóa theo kênh. */
export async function pullOta(db: PrismaClient, code: OtaCode, userId: string) {
  const channel = await loadChannel(db, code, true);
  return logged(db, channel.id, "PULL", userId, async () => {
    const pulledAt = new Date();
    const list = await otaAdapter(code, channel.provider).pullReservations(channel.lastPulledAt, channel.roomMaps);
    const counts = { imported: 0, cancelled: 0, failed: 0, skipped: 0 };
    for (const item of list) counts[await applyReservation(db, channel, item, userId)] += 1;
    await db.otaChannel.update({ where: { id: channel.id }, data: { lastPulledAt: pulledAt } });
    const message = `Nhận ${list.length} đặt phòng từ ${channel.name}: ${counts.imported} mới, ${counts.cancelled} hủy, ${counts.failed} lỗi, ${counts.skipped} đã có.`;
    return { message, status: counts.failed ? "PARTIAL" : "SUCCESS", ...counts };
  });
}

/** Xử lý lại một đặt phòng OTA bị lỗi (sau khi đã ghép mã phòng hoặc thêm phòng). */
export async function retryOtaReservation(db: PrismaClient, id: string, userId: string) {
  const row = await db.otaReservation.findUnique({ where: { id }, include: { channel: { include: { roomMaps: true } } } });
  if (!row) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đặt phòng OTA.");
  if (row.status !== "FAILED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ xử lý lại đặt phòng đang lỗi.");
  const item = row.raw as unknown as PulledReservation;
  if (item.status === "NEW" && row.bookingId) throw new AdminFormError("BUSINESS_RULE_ERROR", "Đặt phòng này đã được tạo.");
  // Re-run as if just pulled: a FAILED NEW reservation is imported again, a FAILED cancellation is re-checked.
  const result = await applyReservation(db, row.channel, item, userId);
  if (result === "failed") throw new AdminFormError("BUSINESS_RULE_ERROR", (await db.otaReservation.findUniqueOrThrow({ where: { id } })).error || "Vẫn lỗi.");
  await db.activityLog.create({ data: { userId, action: "UPDATE", entityType: "OtaReservation", entityId: id, description: `Xử lý lại đặt phòng ${row.channel.name} mã ${row.otaCode}` } });
  return { result };
}
