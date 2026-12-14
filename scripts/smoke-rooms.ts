// Kiểm thử Homestay Phần 1: tòa nhà, hạng phòng và phòng qua API thật (server `next start -p 3099`, DB local).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-rooms.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `RM${Date.now()}`;
let cookie = "";
let checks = 0;

async function call(body: unknown) {
  const response = await fetch(base + "/api/admin/rooms", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
async function ok(body: unknown) {
  const result = await call(body);
  assert.equal(result.status, 200, result.data.error);
  return result.data;
}
async function fails(body: unknown, status: number, text: string) {
  const result = await call(body);
  assert.equal(result.status, status, JSON.stringify(result.data));
  assert.match(result.data.error, new RegExp(text));
  checks++;
}

const typeBody = { action: "saveType", id: null, code: `${prefix}D`, name: `${prefix} Phòng đôi`, standardAdults: 2, standardChildren: 0, maxAdults: 3, maxChildren: 1, priceNight: 800000, priceSession: 500000, priceHour: 100000, extraHourPrice: 50000, extraAdultPrice: 200000, extraChildPrice: 100000, amenities: "Điều hòa, Wifi", description: null };

async function main() {
  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const anonymous = await fetch(base + "/api/admin/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(typeBody) });
  assert.equal(anonymous.status, 403); checks++;

  const type = await ok(typeBody);
  const saved = await prisma.roomType.findUniqueOrThrow({ where: { id: type.id } });
  assert.equal(Number(saved.priceNight), 800000); assert.equal(saved.maxAdults, 3); checks++;
  await fails({ ...typeBody, name: `${prefix} khác` }, 422, "Mã hạng phòng đã tồn tại");
  await fails({ ...typeBody, code: `${prefix}X`, maxAdults: 1 }, 422, "Sức chứa tối đa");
  await fails({ ...typeBody, code: `${prefix}Y`, name: `${prefix} Y`, priceNight: 0, priceSession: 0, priceHour: 0 }, 422, "ít nhất một mức giá");

  const room = await ok({ action: "saveRoom", id: null, name: `${prefix} 101`, roomTypeId: type.id, area: "Nhà chính", sortOrder: 1, note: null });
  await fails({ action: "saveRoom", id: null, name: `${prefix} 101`, roomTypeId: type.id, area: null, sortOrder: 0, note: null }, 422, "Đã có phòng cùng tên");
  await fails({ action: "archiveType", id: type.id }, 422, "còn 1 phòng");

  await ok({ action: "setClean", id: room.id, clean: false });
  assert.equal((await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).cleanStatus, "DIRTY"); checks++;
  await ok({ action: "setClean", id: room.id, clean: true });
  assert.equal((await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).cleanStatus, "CLEAN"); checks++;

  await ok({ ...typeBody, id: type.id, priceNight: 900000 });
  assert.equal(Number((await prisma.roomType.findUniqueOrThrow({ where: { id: type.id } })).priceNight), 900000); checks++;

  const page = await fetch(base + "/admin/rooms", { headers: { cookie } });
  const html = await page.text();
  assert.equal(page.status, 200); assert.ok(html.includes(`${prefix} 101`)); checks++;

  // Tòa nhà: phòng cùng tên ở hai tòa, hạng phòng riêng của một tòa, không ngừng tòa còn phòng.
  const tower = await ok({ action: "saveBuilding", id: null, name: `${prefix} Tòa A`, address: "12 Thạch Sơn, Sa Pa", phone: "0901 000 101", note: null, sortOrder: 1 });
  const garden = await ok({ action: "saveBuilding", id: null, name: `${prefix} Khu vườn`, address: null, phone: null, note: null, sortOrder: 2 });
  await fails({ action: "saveBuilding", id: null, name: `${prefix} tòa a`, address: null, phone: null, note: null, sortOrder: 0 }, 422, "Đã có tòa nhà cùng tên");
  await ok({ action: "saveRoom", id: room.id, name: `${prefix} 101`, roomTypeId: type.id, buildingId: tower.id, area: "Tầng 1", sortOrder: 1, note: null });
  const twin = await ok({ action: "saveRoom", id: null, name: `${prefix} 101`, roomTypeId: type.id, buildingId: garden.id, area: null, sortOrder: 2, note: null });
  await fails({ action: "saveRoom", id: null, name: `${prefix} 101`, roomTypeId: type.id, buildingId: tower.id, area: null, sortOrder: 3, note: null }, 422, "đã có phòng cùng tên");
  const own = await ok({ ...typeBody, code: `${prefix}G`, name: `${prefix} Bungalow`, buildingId: garden.id });
  await fails({ action: "saveRoom", id: null, name: `${prefix} B9`, roomTypeId: own.id, buildingId: tower.id, area: null, sortOrder: 4, note: null }, 422, "hạng phòng riêng của tòa khác");
  const auto = await ok({ action: "saveRoom", id: null, name: `${prefix} B1`, roomTypeId: own.id, area: null, sortOrder: 5, note: null });
  assert.equal(auto.buildingId, garden.id); checks++;
  await fails({ ...typeBody, id: type.id, buildingId: tower.id }, 422, "nằm ngoài");
  await fails({ action: "archiveBuilding", id: garden.id }, 422, "còn 2 phòng");
  const desk = await fetch(base + `/admin/front-desk?b=${tower.id}`, { headers: { cookie } });
  const deskHtml = await desk.text();
  assert.equal(desk.status, 200); assert.ok(deskHtml.includes(`${prefix} Tòa A · Tầng 1`)); assert.ok(!deskHtml.includes(`>${prefix} Khu vườn<!-- --> (`)); checks++;
  const report = await fetch(base + "/admin/reports/stays", { headers: { cookie } });
  const reportHtml = await report.text();
  assert.equal(report.status, 200); assert.ok(reportHtml.includes("Theo tòa nhà") && reportHtml.includes(`${prefix} Khu vườn`)); checks++;
  for (const id of [twin.id, auto.id]) await ok({ action: "archiveRoom", id });
  await ok({ action: "archiveType", id: own.id });
  await ok({ action: "archiveBuilding", id: garden.id });
  await ok({ action: "archiveRoom", id: room.id });
  await ok({ action: "archiveBuilding", id: tower.id });
  assert.equal((await prisma.roomBuilding.count({ where: { id: { in: [tower.id, garden.id] }, status: "ARCHIVED" } })), 2); checks++;
  await ok({ action: "archiveType", id: type.id });
  assert.equal((await prisma.roomType.findUniqueOrThrow({ where: { id: type.id } })).status, "ARCHIVED"); checks++;
  const logs = await prisma.activityLog.count({ where: { entityType: { in: ["Room", "RoomType"] }, entityId: { in: [room.id, type.id] } } });
  assert.ok(logs >= 7, `activity logs ${logs}`); checks++;
  console.log(`rooms: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
