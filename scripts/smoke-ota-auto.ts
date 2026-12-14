// Kiểm thử đồng bộ OTA tự động: đến hạn mới chạy, khóa chống chạy trùng, đẩy phòng trống khi đặt phòng đổi.
// Server 3099 chạy với OTA_AUTO_SYNC=off để bộ hẹn giờ của server không chen vào. DB local.
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-ota-auto.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { autoSyncOta } from "../apps/web/src/server/services/ota-service";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `OA${Date.now()}`;
const MIN = 60_000;
let cookie = "";
let checks = 0;
const check = (name: string, ok: boolean) => { assert.ok(ok, name); checks++; console.log(`PASS ${name}`); };

async function call(path: string, body: unknown) {
  const response = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
async function ok(path: string, body: unknown) {
  const result = await call(path, body);
  assert.equal(result.status, 200, result.data.error);
  return result.data;
}

async function main() {
  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];
  const before = await prisma.otaChannel.findUnique({ where: { code: "TRAVELOKA" }, include: { roomMaps: true } });
  assert.ok(!before?.roomMaps.length, "Traveloka đã có ghép phòng từ trước; chạy kiểm thử với kênh trống");

  const type = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}T`, name: `${prefix} Superior`, standardAdults: 2, maxAdults: 3, priceNight: 800000, priceSession: 450000, priceHour: 90000 });
  const room = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} 1`, roomTypeId: type.id, area: "Khu tự động" });
  const maps = [{ roomTypeId: type.id, otaRoomCode: `${prefix}-SUP` }];

  const off = await call("/api/admin/ota", { action: "save", code: "TRAVELOKA", enabled: false, provider: "MOCK", autoSync: true, syncMinutes: 15, maps });
  check("bật tự động khi kênh tắt bị chặn", off.status === 422 && /Bật kênh trước/.test(off.data.error));
  const short = await call("/api/admin/ota", { action: "save", code: "TRAVELOKA", enabled: true, provider: "MOCK", autoSync: true, syncMinutes: 1, maps });
  check("chu kỳ dưới 5 phút bị chặn", short.status >= 400 && short.status < 500);
  await ok("/api/admin/ota", { action: "save", code: "TRAVELOKA", enabled: true, provider: "MOCK", autoSync: true, syncMinutes: 5, maps });
  const admin = await prisma.user.findFirstOrThrow({ where: { email: { startsWith: "admin" } } });
  const channel = await prisma.otaChannel.findUniqueOrThrow({ where: { code: "TRAVELOKA" } });
  check("ghi người bật tự động", channel.autoSync && channel.syncMinutes === 5 && channel.autoSyncById === admin.id);

  // Kênh có thể còn giờ lấy của lần chạy trước: chạy "như sau 10 phút" để chắc chắn đến hạn.
  const t0 = new Date();
  const run1 = (await autoSyncOta(prisma, new Date(t0.getTime() + 10 * MIN))).find((item) => item.code === "TRAVELOKA");
  check("lần đầu: chạy ngay", Boolean(run1?.ok) && /2 mới/.test(run1!.message));
  const bookings = await prisma.roomBooking.findMany({ where: { roomTypeId: type.id, channel: "Traveloka" } });
  check("đặt phòng tự động vào Lễ tân, ghi dưới tên người bật", bookings.length === 2 && bookings.every((row) => row.createdById === admin.id));
  const logs = await prisma.otaSyncLog.findMany({ where: { channelId: channel.id, createdAt: { gte: t0 } } });
  check("nhật ký ghi cả lấy và đẩy, đánh dấu Tự động", logs.some((row) => row.action === "PULL" && row.message.startsWith("Tự động:")) && logs.some((row) => row.action === "PUSH" && row.message.startsWith("Tự động:")));

  check("chưa đến hạn: không chạy", !(await autoSyncOta(prisma, new Date(Date.now() + 2 * MIN))).some((item) => item.code === "TRAVELOKA"));
  const run2 = (await autoSyncOta(prisma, new Date(Date.now() + 6 * MIN))).find((item) => item.code === "TRAVELOKA");
  check("đến hạn: chạy, nhận khách hủy", Boolean(run2?.ok) && /1 hủy/.test(run2!.message));

  await prisma.otaChannel.update({ where: { id: channel.id }, data: { syncLockedUntil: new Date(Date.now() + 3 * MIN) } });
  const locked = await call("/api/admin/ota", { action: "pull", code: "TRAVELOKA" });
  check("đang đồng bộ: bấm tay bị chặn", locked.status === 422 && /đang đồng bộ/.test(locked.data.error));
  const run3 = (await autoSyncOta(prisma, new Date(Date.now() + 20 * MIN))).find((item) => item.code === "TRAVELOKA");
  check("đang đồng bộ: lần tự động bỏ qua, báo lại", run3 !== undefined && !run3.ok);
  await prisma.otaChannel.update({ where: { id: channel.id }, data: { syncLockedUntil: new Date(Date.now() - MIN) } });
  check("khóa quá hạn thì không chặn", (await call("/api/admin/ota", { action: "push", code: "TRAVELOKA" })).status === 200);
  check("xong thì nhả khóa", (await prisma.otaChannel.findUniqueOrThrow({ where: { id: channel.id } })).syncLockedUntil === null);

  const t1 = new Date();
  const walkIn = await ok("/api/admin/room-bookings", { action: "save", customerName: `${prefix} Khách lẻ`, phone: "0900000005", channel: "Khách đến trực tiếp", roomTypeId: type.id, roomId: room.id, stayType: "NIGHT", checkInAt: new Date(Date.now() + 60 * 24 * 60 * MIN).toISOString(), checkOutAt: new Date(Date.now() + 61 * 24 * 60 * MIN).toISOString(), adults: 1, children: 0 });
  let pushedLog = null;
  for (let i = 0; i < 20 && !pushedLog; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    pushedLog = await prisma.otaSyncLog.findFirst({ where: { channelId: channel.id, action: "PUSH", createdAt: { gte: t1 }, message: { contains: "sau khi đặt phòng thay đổi" } } });
  }
  check("đặt phòng ở Lễ tân: đẩy phòng trống ngay", Boolean(pushedLog));

  const page = await fetch(`${base}/admin/ota`, { headers: { cookie } }).then((response) => response.text());
  check("màn Kênh OTA hiện chu kỳ", page.includes("Tự động mỗi") && page.includes("5"));

  for (const booking of await prisma.roomBooking.findMany({ where: { roomTypeId: type.id, status: "BOOKED" } })) await ok("/api/admin/room-bookings", { action: "cancel", id: booking.id, reason: "Dọn dữ liệu kiểm thử", deposit: null });
  void walkIn;
  await ok("/api/admin/ota", { action: "save", code: "TRAVELOKA", enabled: before?.enabled ?? false, provider: before?.provider ?? "MOCK", autoSync: false, syncMinutes: 15, maps: [] });
  await ok("/api/admin/rooms", { action: "archiveRoom", id: room.id });
  await ok("/api/admin/rooms", { action: "archiveType", id: type.id });
  console.log(`ota auto: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
