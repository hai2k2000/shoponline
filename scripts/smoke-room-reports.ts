// Kiểm thử Homestay Phần 5: báo cáo lưu trú và ô Dashboard (server 3099, DB local).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-room-reports.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { stayReport, stayToday } from "../apps/web/src/server/services/room-report-service";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `RR${Date.now()}`;
const H = 3_600_000;
let cookie = "";
let checks = 0;
const check = (name: string, ok: boolean) => { assert.ok(ok, name); checks++; console.log(`PASS ${name}`); };

async function ok(path: string, body: unknown) {
  const response = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, 200, data.error);
  return data;
}

async function main() {
  const todayIso = new Date(Date.now() + 7 * H).toISOString().slice(0, 10);
  const start = new Date(`${todayIso}T00:00:00+07:00`);
  const bounds = { gte: start, lt: new Date(start.getTime() + 24 * H) };
  const tomorrowNoon = new Date(start.getTime() + 36 * H);

  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const type = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}T`, name: `${prefix} Gia đình`, standardAdults: 2, maxAdults: 4, priceNight: 700000, priceSession: 400000, priceHour: 90000 });
  const roomA = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} A`, roomTypeId: type.id, area: "Khu đồi" });
  const roomB = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} B`, roomTypeId: type.id, area: "Khu đồi" });
  const before = await stayReport(prisma, bounds, null);
  const todayBefore = await stayToday(prisma, null);
  const channel = `Kênh thử ${prefix}`;

  const stay = { action: "save", customerName: `${prefix} Khách`, phone: "0900000004", channel, roomTypeId: type.id, stayType: "NIGHT", checkInAt: new Date(Date.now() - H).toISOString(), checkOutAt: tomorrowNoon.toISOString(), adults: 2, children: 0 };
  const kept = await ok("/api/admin/room-bookings", { ...stay, roomId: roomA.id });
  const cancelled = await ok("/api/admin/room-bookings", { ...stay, roomId: roomB.id });
  await ok("/api/admin/room-bookings", { action: "cancel", id: cancelled.id, reason: "Khách đổi lịch", deposit: null });
  await ok("/api/admin/room-bookings", { action: "checkIn", id: kept.id, roomId: null });
  const inHouse = await stayToday(prisma, null);
  check("Dashboard: phòng có khách tăng 1", inHouse.inHouse === todayBefore.inHouse + 1 && inHouse.rooms === todayBefore.rooms);
  check("Dashboard: khách trả phòng hôm nay không tính khách ở qua mai", inHouse.departures === todayBefore.departures);

  const out = await ok("/api/admin/room-bookings", { action: "checkOut", id: kept.id, paymentMethod: "CASH", discount: 50000, amountPaid: null, cashReceived: null, reference: null });
  const after = await stayReport(prisma, bounds, null);
  const row = after.byType.find((item) => item.name === `${prefix} Gia đình`)!;
  check("hạng phòng: 2 phòng, 1 đêm đã bán, công suất 50%", row.rooms === 2 && row.sold === 1 && row.occupancy === 50);
  check("hạng phòng: doanh thu = hóa đơn (đã trừ giảm giá)", row.stays === 1 && row.total === out.total && row.room === 700000 && row.total === 650000);
  check("tổng doanh thu tăng đúng hóa đơn", after.revenue === before.revenue + out.total && after.stays === before.stays + 1);
  check("tổng đêm phòng tăng 1, đặt hủy không tính", after.soldNights === before.soldNights + 1 && after.totalRooms === before.totalRooms);
  const byChannel = after.byChannel.find((item) => item.channel === channel)!;
  check("theo kênh: 2 đặt, 1 hủy, 1 trả phòng", byChannel.booked === 2 && byChannel.cancelled === 1 && byChannel.noShow === 0 && byChannel.stays === 1 && byChannel.total === 650000);
  check("theo ngày: hôm nay có thêm 1 phòng qua đêm", after.daily[0].date === todayIso && after.daily[0].sold === before.daily[0].sold + 1);
  check("phòng trả xong tính chưa dọn", (await stayToday(prisma, null)).dirty === inHouse.dirty + 1);

  const page = await fetch(`${base}/admin/reports/stays?range=today`, { headers: { cookie } }).then((response) => response.text());
  check("tổng bảng hạng phòng khớp các dòng", after.byType.reduce((sum, item) => sum + item.sold, 0) === after.soldNights && after.byType.reduce((sum, item) => sum + item.stays, 0) === after.stays);
  check("trang Báo cáo lưu trú", page.includes("Báo cáo lưu trú") && page.includes(channel) && page.includes("Công suất theo ngày"));
  const dashboard = await fetch(`${base}/admin/dashboard`, { headers: { cookie } }).then((response) => response.text());
  check("Dashboard có ô lưu trú", dashboard.includes("Lưu trú hôm nay") && dashboard.includes("Công suất tháng"));

  for (const room of [roomA, roomB]) await ok("/api/admin/rooms", { action: "archiveRoom", id: room.id });
  await ok("/api/admin/rooms", { action: "archiveType", id: type.id });
  console.log(`room reports: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
