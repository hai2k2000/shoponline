// Kiểm thử trang giới thiệu homestay và đặt phòng online công khai (server 3099, DB local, cần ngành HOMESTAY).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-public-booking.ts (server mới khởi động: giới hạn 5 lần/10 phút theo IP)
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
let checks = 0;
const check = (name: string, ok: boolean) => { assert.ok(ok, name); checks++; console.log(`PASS ${name}`); };

async function book(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const response = await fetch(`${base}/api/public/room-booking`, { method: "POST", body });
  return { status: response.status, data: await response.json() as { ok?: boolean; code?: string; error?: string } };
}

async function main() {
  const home = await fetch(`${base}/`, { redirect: "manual" });
  const html = await home.text();
  check("trang chủ mở công khai", home.status === 200 && html.includes('data-type="place"'));
  check("không lộ số nhà", !/<address[^>]*>\s*\d/.test(html));
  const direct = await fetch(`${base}/gioi-thieu`, { redirect: "manual" });
  check("/gioi-thieu trực tiếp vẫn khóa", direct.status === 307);

  const type = await prisma.roomType.findFirstOrThrow({ where: { status: "ACTIVE" }, orderBy: { priceNight: "asc" } });
  check("form có hạng phòng", html.includes(`value="${type.id}"`));
  const year = new Date().getFullYear() + 1;
  const valid = { arrival: `10/03/${year}`, departure: `12/03/${year}`, roomType: type.id, guests: "1", name: "Khách thử web", phone: `09${String(Date.now()).slice(-8)}` };

  check("bot điền ô ẩn không tạo đặt phòng", (await book({ ...valid, website: "spam" })).data.ok === true);
  check("ngày sai bị chặn", (await book({ ...valid, arrival: "31/02/2027" })).status === 400);
  check("vượt số khách bị chặn", (await book({ ...valid, guests: String(type.maxAdults + 1) })).status === 400);
  const made = await book(valid);
  check("đặt phòng hợp lệ", made.status === 200 && Boolean(made.data.code));
  const row = await prisma.roomBooking.findUniqueOrThrow({ where: { code: made.data.code! } });
  check("kênh Website, chờ nhận, không người tạo", row.channel === "Website" && row.status === "BOOKED" && row.createdById === null && row.phone === valid.phone);
  check("giờ nhận 14:00, trả 12:00 giờ VN", row.checkInAt.toISOString().endsWith("07:00:00.000Z") && row.checkOutAt.toISOString().endsWith("05:00:00.000Z"));
  check("báo lễ tân", Boolean(await prisma.notification.findFirst({ where: { entityType: "RoomBooking", entityId: row.id } })));
  check("ô ẩn không tạo thêm", (await prisma.roomBooking.count({ where: { phone: valid.phone } })) === 1);

  let limited = false;
  for (let i = 0; i < 6 && !limited; i++) limited = (await book({ arrival: "x" })).status === 429;
  check("giới hạn số lần gửi", limited);

  await prisma.notification.deleteMany({ where: { entityType: "RoomBooking", entityId: row.id } });
  await prisma.activityLog.deleteMany({ where: { entityType: "RoomBooking", entityId: row.id } });
  await prisma.roomBooking.delete({ where: { id: row.id } });
  console.log(`OK ${checks} checks`);
}

main().finally(() => prisma.$disconnect());
