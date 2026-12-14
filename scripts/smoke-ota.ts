// Kiểm thử Homestay: kênh OTA giả lập (thiết lập, đẩy phòng trống / giá, nhận và hủy đặt phòng, xử lý lỗi). Server 3099, DB local.
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-ota.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { openSecrets } from "../apps/web/src/lib/secret-box";
import { buildAri } from "../apps/web/src/server/services/ota-service";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `OT${Date.now()}`;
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
const ota = (body: unknown) => ok("/api/admin/ota", body);

async function main() {
  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const type = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}T`, name: `${prefix} Deluxe`, standardAdults: 2, maxAdults: 3, priceNight: 900000, priceSession: 500000, priceHour: 100000 });
  const room = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} 1`, roomTypeId: type.id, area: "Khu OTA" });
  const before = await prisma.otaChannel.findUnique({ where: { code: "AGODA" }, include: { roomMaps: true } });

  const bad = await call("/api/admin/ota", { action: "save", code: "AGODA", enabled: true, provider: "MOCK", maps: [] });
  check("bật kênh khi chưa ghép phòng bị chặn", bad.status === 422 && /Ghép ít nhất/.test(bad.data.error));
  const live = await call("/api/admin/ota", { action: "save", code: "AGODA", enabled: true, provider: "LIVE", propertyId: "999", secrets: { username: "thu-nghiem", apiKey: "khoa-thu-nghiem" }, maps: [{ roomTypeId: type.id, otaRoomCode: `${prefix}-DLX` }] });
  check("lưu kết nối thật", live.status === 200);
  const stored = await prisma.otaChannel.findUniqueOrThrow({ where: { code: "AGODA" } });
  check("khóa API được mã hóa", Boolean(stored.secrets) && !stored.secrets!.includes("khoa-thu-nghiem"));
  const page = await fetch(`${base}/admin/ota`, { headers: { cookie } }).then((response) => response.text());
  check("trang Kênh OTA không lộ khóa API", page.includes("Kênh OTA") && !page.includes("khoa-thu-nghiem"));
  const liveTest = await call("/api/admin/ota", { action: "test", code: "AGODA" });
  check("kết nối thật chưa có tài khoản đối tác: báo rõ", liveTest.status === 422 && /cần tài khoản đối tác/.test(liveTest.data.error));
  check("lỗi được ghi nhật ký", (await prisma.otaSyncLog.findFirstOrThrow({ where: { channelId: stored.id }, orderBy: { createdAt: "desc" } })).status === "FAILED");

  // Giữ mã phòng cũ của Agoda (nếu có) để không làm mất ghép đang dùng.
  const keepMaps = (before?.roomMaps || []).filter((map) => map.roomTypeId !== type.id).map((map) => ({ roomTypeId: map.roomTypeId, otaRoomCode: map.otaRoomCode }));
  await ota({ action: "save", code: "AGODA", enabled: true, provider: "MOCK", propertyId: "999", secrets: { username: null, apiKey: null }, maps: [{ roomTypeId: type.id, otaRoomCode: `${prefix}-DLX` }, ...keepMaps] });
  check("giữ khóa API khi để trống", openSecrets((await prisma.otaChannel.findUniqueOrThrow({ where: { code: "AGODA" } })).secrets)?.apiKey === "khoa-thu-nghiem");
  check("kiểm tra giả lập", /sẵn sàng/.test((await ota({ action: "test", code: "AGODA" })).message));

  const pushed = await ota({ action: "push", code: "AGODA" });
  check("đẩy phòng trống, giá 30 ngày", pushed.pushed >= 30 && pushed.rows[0].available === 1 && pushed.rows[0].price === 900000);

  // Ghép mới của hạng phòng này là ghép đầu tiên? Giả lập dùng ghép đầu tiên theo thời gian tạo; chỉ chạy kiểm thử nhận phòng khi đúng.
  const firstMap = await prisma.otaRoomMap.findFirstOrThrow({ where: { channel: { code: "AGODA" } }, orderBy: { createdAt: "asc" } });
  assert.equal(firstMap.roomTypeId, type.id, "Agoda đã có ghép phòng khác từ trước; chạy kiểm thử với kênh trống");
  const pull1 = await ota({ action: "pull", code: "AGODA" });
  check("lấy lần 1: 2 mới, 1 lỗi", pull1.imported === 2 && pull1.failed === 1 && pull1.cancelled === 0);
  const res = await prisma.otaReservation.findMany({ where: { otaCode: { startsWith: `MOCK-AGODA-${firstMap.id}` } } });
  const imported = res.filter((row) => row.status === "IMPORTED");
  const bookings = await prisma.roomBooking.findMany({ where: { id: { in: imported.map((row) => row.bookingId!) } } });
  check("tạo đặt phòng kênh Agoda, đúng hạng, tính giá theo bảng giá", bookings.length === 2 && bookings.every((row) => row.channel === "Agoda" && row.roomTypeId === type.id && row.status === "BOOKED") && bookings.some((row) => Number(row.estimatedAmount) === 1800000));
  check("lỗi mã phòng chưa ghép", res.some((row) => row.status === "FAILED" && /chưa ghép/.test(row.error || "")));

  const ari = await buildAri(prisma, [{ roomTypeId: type.id, otaRoomCode: "X" }], 33);
  check("phòng trống giảm theo đặt phòng OTA (đêm 30, 31 hết phòng)", ari[29].available === 1 && ari[30].available === 0 && ari[31].available === 0 && ari[32].available === 1);

  const pull2 = await ota({ action: "pull", code: "AGODA" });
  check("lấy lần 2: khách hủy 1, không nhận trùng", pull2.cancelled === 1 && pull2.imported === 0 && pull2.skipped === 1);
  const cancelledRes = await prisma.otaReservation.findFirstOrThrow({ where: { otaCode: `MOCK-AGODA-${firstMap.id}-2` } });
  check("đặt phòng bị hủy theo kênh", cancelledRes.status === "CANCELLED" && (await prisma.roomBooking.findUniqueOrThrow({ where: { id: cancelledRes.bookingId! } })).status === "CANCELLED");

  const failed = res.find((row) => row.status === "FAILED")!;
  const stillFailed = await call("/api/admin/ota", { action: "retry", id: failed.id });
  check("xử lý lại khi vẫn chưa ghép: báo lỗi", stillFailed.status === 422 && /chưa ghép/.test(stillFailed.data.error));
  const type2 = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}F`, name: `${prefix} Family`, standardAdults: 2, maxAdults: 4, priceNight: 1200000, priceSession: 700000, priceHour: 150000 });
  const room2 = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} 2`, roomTypeId: type2.id, area: "Khu OTA" });
  await ota({ action: "save", code: "AGODA", enabled: true, provider: "MOCK", propertyId: "999", maps: [{ roomTypeId: type.id, otaRoomCode: `${prefix}-DLX` }, { roomTypeId: type2.id, otaRoomCode: `${prefix}-DLX-KHAC` }, ...keepMaps] });
  check("ghép xong thì xử lý lại được", (await ota({ action: "retry", id: failed.id })).result === "imported");
  check("giữ ghép cũ khi lưu lại", (await prisma.otaRoomMap.findUniqueOrThrow({ where: { id: firstMap.id } })).otaRoomCode === `${prefix}-DLX`);

  // Dọn: hủy các đặt phòng còn chờ, ngừng phòng và hạng phòng thử, trả Agoda về như trước.
  for (const booking of await prisma.roomBooking.findMany({ where: { roomTypeId: { in: [type.id, type2.id] }, status: "BOOKED" } })) await ok("/api/admin/room-bookings", { action: "cancel", id: booking.id, reason: "Dọn dữ liệu kiểm thử", deposit: null });
  await ota({ action: "save", code: "AGODA", enabled: before?.enabled ?? false, provider: before?.provider ?? "MOCK", propertyId: before?.propertyId ?? null, secrets: { username: "", apiKey: "" }, maps: keepMaps });
  for (const id of [room.id, room2.id]) await ok("/api/admin/rooms", { action: "archiveRoom", id });
  for (const id of [type.id, type2.id]) await ok("/api/admin/rooms", { action: "archiveType", id });
  console.log(`ota: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
