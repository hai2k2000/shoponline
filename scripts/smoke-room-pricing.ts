// Kiểm thử Homestay Phần 4: bảng giá cuối tuần, mùa / dịp lễ, áp vào đặt phòng và trả phòng (server 3099, DB local).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-room-pricing.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { estimateStay, rateOn, type RoomRate } from "../apps/web/src/lib/room-pricing";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `RP${Date.now()}`;
const H = 3_600_000;
let cookie = "";
let checks = 0;
const check = (name: string, ok: boolean) => { assert.ok(ok, name); checks++; console.log(`PASS ${name}`); };
const vn = (value: string) => new Date(`${value.replace(" ", "T")}:00+07:00`);

async function call(path: string, body: unknown) {
  const response = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
async function ok(path: string, body: unknown) {
  const result = await call(path, body);
  assert.equal(result.status, 200, result.data.error);
  return result.data;
}
async function fails(name: string, body: unknown, text: string) {
  const result = await call("/api/admin/rooms", body);
  check(name, result.status === 422 && new RegExp(text).test(result.data.error));
}

async function main() {
  // 2030-03-01 là Thứ sáu.
  const weekend: RoomRate = { weekdays: [6, 0], from: null, to: null, priority: 5, night: 960000, session: null, hour: 150000 };
  const holiday: RoomRate = { weekdays: [], from: "2030-03-02", to: "2030-03-02", priority: 10, night: 1500000, session: null, hour: null };
  const type = { standardAdults: 2, standardChildren: 0, priceNight: 800000, priceSession: 500000, priceHour: 100000, extraAdultPrice: 0, extraChildPrice: 0, rates: [weekend, holiday] };
  check("Thứ sáu giá cơ sở", rateOn(type, "NIGHT", "2030-03-01") === 800000);
  check("Chủ nhật giá cuối tuần", rateOn(type, "NIGHT", "2030-03-03") === 960000);
  check("ngày lễ thắng cuối tuần (ưu tiên cao hơn)", rateOn(type, "NIGHT", "2030-03-02") === 1500000);
  check("không có giá buổi trong bảng thì dùng giá cơ sở", rateOn(type, "SESSION", "2030-03-03") === 500000);
  const stay = estimateStay(type, "NIGHT", vn("2030-03-01 14:00"), vn("2030-03-04 12:00"), 2, 0);
  check("3 đêm tính riêng từng đêm", stay.base === 800000 + 1500000 + 960000 && stay.priceText === "3 đêm (800.000 + 1.500.000 + 960.000)");
  check("theo giờ lấy giá ngày nhận phòng", estimateStay(type, "HOUR", vn("2030-03-03 10:00"), vn("2030-03-03 12:00"), 2, 0).total === 300000);
  check("bằng ưu tiên: bảng sau thắng", rateOn({ ...type, rates: [weekend, { ...weekend, night: 990000 }] }, "NIGHT", "2030-03-03") === 990000);

  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const roomType = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}T`, name: `${prefix} Bungalow`, standardAdults: 2, maxAdults: 2, priceNight: 800000, priceSession: 500000, priceHour: 100000 });
  const room = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} 1`, roomTypeId: roomType.id, area: "Khu vườn" });

  await fails("bảng giá không có giá", { action: "savePriceBook", name: `${prefix} rỗng`, items: [{ roomTypeId: roomType.id }] }, "ít nhất một hạng phòng");
  await fails("ngày kết thúc trước ngày bắt đầu", { action: "savePriceBook", name: `${prefix} sai ngày`, startDate: "2031-01-05", endDate: "2031-01-01", items: [{ roomTypeId: roomType.id, priceNight: 1 }] }, "Ngày kết thúc");

  // Một Thứ sáu trong tương lai xa, và ngày lễ là Thứ bảy kế tiếp.
  let friday = Date.parse(`${new Date(Date.now() + 400 * 24 * H).toISOString().slice(0, 10)}T00:00:00Z`);
  while (new Date(friday).getUTCDay() !== 5) friday += 24 * H;
  const day = (offset: number) => new Date(friday + offset * 24 * H).toISOString().slice(0, 10);
  const weekendBook = await ok("/api/admin/rooms", { action: "savePriceBook", name: `${prefix} Cuối tuần`, weekdays: [6, 0], priority: 5, items: [{ roomTypeId: roomType.id, priceNight: 960000 }] });
  const holidayBook = await ok("/api/admin/rooms", { action: "savePriceBook", name: `${prefix} Lễ`, startDate: day(1), endDate: day(1), priority: 10, items: [{ roomTypeId: roomType.id, priceNight: 1500000 }] });
  const saved = await prisma.roomPriceBook.findUniqueOrThrow({ where: { id: weekendBook.id }, include: { items: true } });
  check("lưu bảng giá", saved.weekdays === "0,6" && saved.items.length === 1 && Number(saved.items[0].priceNight) === 960000);

  const booking = (extra: Record<string, unknown>) => ({ action: "save", customerName: `${prefix} Khách`, phone: "0900000003", channel: "Website", roomTypeId: roomType.id, roomId: room.id, stayType: "NIGHT", checkInAt: vn(`${day(0)} 14:00`).toISOString(), checkOutAt: vn(`${day(3)} 12:00`).toISOString(), adults: 2, children: 0, ...extra });
  const first = await ok("/api/admin/room-bookings", booking({}));
  check("đặt phòng áp giá lễ và cuối tuần", first.estimatedAmount === 800000 + 1500000 + 960000);

  await ok("/api/admin/rooms", { action: "setPriceBookActive", id: holidayBook.id, active: false });
  await ok("/api/admin/room-bookings", { ...booking({}), id: first.id });
  check("tạm ngừng bảng lễ thì về giá cuối tuần", Number((await prisma.roomBooking.findUniqueOrThrow({ where: { id: first.id } })).estimatedAmount) === 800000 + 960000 + 960000);
  await ok("/api/admin/rooms", { action: "archivePriceBook", id: holidayBook.id });
  check("xóa bảng giá", (await prisma.roomPriceBook.findUniqueOrThrow({ where: { id: holidayBook.id } })).status === "ARCHIVED");

  // Trả phòng theo giờ dùng bảng giá mọi ngày.
  const allDays = await ok("/api/admin/rooms", { action: "savePriceBook", name: `${prefix} Giờ vàng`, priority: 1, items: [{ roomTypeId: roomType.id, priceHour: 130000 }] });
  await ok("/api/admin/room-bookings", { action: "cancel", id: first.id, reason: "Dọn dữ liệu kiểm thử", deposit: null });
  const hourly = await ok("/api/admin/room-bookings", booking({ stayType: "HOUR", checkInAt: new Date(Date.now() - 5 * 60_000).toISOString(), checkOutAt: new Date(Date.now() + 2 * H).toISOString() }));
  await ok("/api/admin/room-bookings", { action: "checkIn", id: hourly.id, roomId: null });
  const out = await ok("/api/admin/room-bookings", { action: "checkOut", id: hourly.id, paymentMethod: "CASH", discount: 0, amountPaid: null, cashReceived: null, reference: null });
  // Bảng cuối tuần chỉ có giá đêm, nên giá giờ luôn lấy từ bảng "Giờ vàng".
  check("trả phòng áp bảng giá", out.total === 130000);

  const page = await fetch(`${base}/admin/rooms`, { headers: { cookie } }).then((response) => response.text());
  check("trang Phòng lưu trú có tab Bảng giá", page.includes("Bảng giá"));

  for (const id of [weekendBook.id, allDays.id]) await ok("/api/admin/rooms", { action: "archivePriceBook", id });
  await ok("/api/admin/rooms", { action: "archiveRoom", id: room.id });
  await ok("/api/admin/rooms", { action: "archiveType", id: roomType.id });
  console.log(`room pricing: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
