import { after, NextResponse, type NextRequest } from "next/server";
import { AdminFormError } from "@/lib/admin-form";
import { getBusinessType } from "@/lib/admin-feature";
import { clientIpFromHeaders } from "@/lib/activity-log";
import { hasFeature } from "@/lib/business-types";
import { prisma } from "@/lib/prisma";
import { pushAutoChannels } from "@/server/services/ota-service";
import { saveBooking } from "@/server/services/room-booking-service";

const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;
// shortcut: in-memory per-process limit, resets on restart; move to Redis if the web runs more than one instance.
const recent = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((at) => now - at < WINDOW_MS);
  hits.push(now);
  recent.set(ip, hits);
  if (recent.size > 5000) recent.clear();
  return hits.length > MAX_PER_WINDOW;
}

/** "dd/mm/yyyy" giờ Việt Nam → ngày ISO "yyyy-mm-dd", null nếu sai. */
function parseVnDate(text: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Khách đặt phòng từ trang giới thiệu: tạo đặt phòng chờ (kênh Website) để lễ tân gọi xác nhận. */
export async function POST(request: NextRequest) {
  if (!hasFeature(await getBusinessType(), "rooms")) return fail("Chưa nhận đặt phòng online.", 404);
  const form = await request.formData().catch(() => null);
  if (!form) return fail("Dữ liệu không hợp lệ.");
  const field = (name: string) => String(form.get(name) ?? "").trim();
  // Bot điền ô ẩn: trả như thành công để bot không thử lại.
  if (field("website")) return NextResponse.json({ ok: true });
  if (limited(clientIpFromHeaders(request.headers) ?? "unknown")) return fail("Gửi quá nhiều lần, thử lại sau ít phút.", 429);

  const arrival = parseVnDate(field("arrival"));
  const departure = parseVnDate(field("departure"));
  if (!arrival || !departure) return fail("Ngày đến, ngày đi viết theo dạng 20/12/2026.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  if (arrival < today) return fail("Ngày đến đã qua.");
  const guests = Number(field("guests"));
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) return fail("Số khách là một số từ 1 đến 20.");
  const phone = field("phone").replace(/[^\d+]/g, "");
  if (!/^\+?\d{9,12}$/.test(phone)) return fail("Số điện thoại chưa đúng.");

  try {
    const booking = await prisma.$transaction((tx) => saveBooking(tx, {
      id: null, customerId: null, customerName: field("name").slice(0, 120), phone, channel: "Website",
      roomTypeId: field("roomType").slice(0, 64), roomId: null, stayType: "NIGHT",
      checkInAt: new Date(`${arrival}T14:00:00+07:00`), checkOutAt: new Date(`${departure}T12:00:00+07:00`),
      adults: guests, children: 0, note: "Khách tự đặt trên trang giới thiệu, cần gọi xác nhận.", deposit: null, branchId: null,
    }, null));
    await prisma.notification.create({ data: { level: "INFO", title: `Đặt phòng online ${booking.code}`, message: `${field("name").slice(0, 120)} ${phone} · ${arrival} → ${departure} · ${guests} khách. Gọi khách xác nhận.`.slice(0, 500), entityType: "RoomBooking", entityId: booking.id } });
    after(() => pushAutoChannels(prisma).catch((error) => console.error("OTA push failed", error)));
    return NextResponse.json({ ok: true, code: booking.code });
  } catch (error) {
    if (error instanceof AdminFormError) return fail(error.message);
    console.error("Public booking failed", error);
    return fail("Chưa gửi được, vui lòng thử lại.", 500);
  }
}
