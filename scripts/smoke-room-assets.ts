// Kiểm thử Homestay: tài sản phòng / khu chung và sửa chữa qua API thật (server `next start -p 3099`, DB local).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-room-assets.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `RA${Date.now()}`;
let cookie = "";
let checks = 0;

async function call(url: string, body: unknown) {
  const response = await fetch(base + url, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
async function ok(url: string, body: unknown) {
  const result = await call(url, body);
  assert.equal(result.status, 200, result.data.error);
  return result.data;
}
async function fails(body: unknown, text: string) {
  const result = await call("/api/admin/room-assets", body);
  assert.equal(result.status, 422, JSON.stringify(result.data));
  assert.match(result.data.error, new RegExp(text));
  checks++;
}
const asset = (extra: Record<string, unknown>) => ({ action: "save", id: null, code: null, name: `${prefix} Điều hòa`, group: "Điện lạnh", roomId: null, buildingId: null, quantity: 1, value: 7_500_000, purchaseDate: "2025-06-01", note: null, ...extra });

async function main() {
  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const anonymous = await fetch(base + "/api/admin/room-assets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(asset({})) });
  assert.equal(anonymous.status, 403); checks++;

  const building = await ok("/api/admin/rooms", { action: "saveBuilding", id: null, name: `${prefix} Tòa`, address: null, phone: null, note: null, sortOrder: 0 });
  const type = await ok("/api/admin/rooms", { action: "saveType", id: null, code: `${prefix}T`, name: `${prefix} Hạng`, priceNight: 500000 });
  const room = await ok("/api/admin/rooms", { action: "saveRoom", id: null, name: `${prefix} 101`, roomTypeId: type.id, buildingId: building.id, area: null, sortOrder: 0, note: null });

  await fails(asset({}), "Chọn phòng, hoặc tòa nhà");
  const inRoom = await ok("/api/admin/room-assets", asset({ roomId: room.id }));
  assert.match(inRoom.code, /^TS\d{4,}$/); assert.equal(inRoom.buildingId, building.id); checks++;
  const common = await ok("/api/admin/room-assets", asset({ name: `${prefix} Máy giặt`, group: "Thiết bị giặt", buildingId: building.id, code: `${prefix}MG` }));
  assert.equal(common.roomId, null); checks++;
  await fails(asset({ roomId: room.id, code: `${prefix}mg` }), "Mã tài sản đã tồn tại");

  await ok("/api/admin/room-assets", { action: "setCondition", id: inRoom.id, condition: "BROKEN", note: "Không lạnh" });
  const desk = await (await fetch(base + "/admin/front-desk", { headers: { cookie } })).text();
  assert.ok(desk.includes("tài sản hỏng / đang sửa")); checks++;

  const before = await prisma.expense.count({ where: { category: "Sửa chữa tài sản" } });
  await ok("/api/admin/room-assets", { action: "repair", id: inRoom.id, description: "Nạp gas", vendor: "Thợ A", cost: 650000, fixed: false });
  assert.equal((await prisma.roomAsset.findUniqueOrThrow({ where: { id: inRoom.id } })).condition, "REPAIRING"); checks++;
  await ok("/api/admin/room-assets", { action: "repair", id: inRoom.id, description: "Thay tụ", vendor: null, cost: 0, fixed: true });
  assert.equal((await prisma.roomAsset.findUniqueOrThrow({ where: { id: inRoom.id } })).condition, "GOOD"); checks++;
  const repairs = await prisma.roomAssetRepair.findMany({ where: { assetId: inRoom.id } });
  assert.equal(repairs.length, 2); checks++;
  assert.equal(await prisma.expense.count({ where: { category: "Sửa chữa tài sản" } }), before + 1, "only the paid repair creates an expense"); checks++;
  const expense = await prisma.expense.findUniqueOrThrow({ where: { id: repairs.find((row) => row.cost.toNumber() > 0)!.expenseId! } });
  assert.equal(expense.amount.toNumber(), 650000); assert.ok(expense.title.includes(`${prefix} 101`)); checks++;

  const page = await fetch(base + "/admin/room-assets", { headers: { cookie } });
  const html = await page.text();
  assert.equal(page.status, 200); assert.ok(html.includes(`${prefix}MG`) && html.includes("Tài sản")); checks++;

  // Lễ tân (SALES): được báo hỏng, không được sửa thông tin hay ghi sửa chữa.
  const sales = await prisma.user.create({ data: { name: `${prefix} Lễ tân`, email: `${prefix.toLowerCase()}-sales@shoponline.local`, passwordHash: "not-used", role: "SALES", status: "ACTIVE" } });
  const body = Buffer.from(JSON.stringify({ userId: sales.id, email: sales.email, role: sales.role, exp: Date.now() + 3_600_000 })).toString("base64url");
  const salesCookie = `shoponline.session=${body}.${createHmac("sha256", process.env.AUTH_SECRET || "").update(body).digest("base64url")}`;
  const asSales = async (url: string, payload: unknown) => fetch(base + url, { method: "POST", headers: { "content-type": "application/json", cookie: salesCookie }, body: JSON.stringify(payload) });
  assert.equal((await asSales("/api/admin/room-assets/report", { id: common.id, note: "Máy kêu to" })).status, 200);
  assert.equal((await prisma.roomAsset.findUniqueOrThrow({ where: { id: common.id } })).condition, "BROKEN"); checks++;
  assert.equal((await asSales("/api/admin/room-assets/report", { id: common.id, note: null })).status, 422); checks++;
  assert.equal((await asSales("/api/admin/room-assets", { action: "repair", id: common.id, description: "Tự sửa", cost: 0, fixed: true })).status, 403); checks++;
  assert.equal((await asSales("/api/admin/room-assets", asset({ roomId: room.id }))).status, 403); checks++;
  const salesPage = await (await fetch(base + "/admin/room-assets", { headers: { cookie: salesCookie } })).text();
  assert.ok(salesPage.includes("Báo hỏng") && !salesPage.includes("Thêm tài sản")); checks++;
  await prisma.user.update({ where: { id: sales.id }, data: { status: "ARCHIVED" } });

  const blank = await call("/api/admin/room-assets", { action: "repair", id: inRoom.id, description: "  ", cost: 0, fixed: true });
  assert.equal(blank.status, 400); checks++;
  for (const id of [inRoom.id, common.id]) await ok("/api/admin/room-assets", { action: "archive", id });
  assert.equal(await prisma.roomAsset.count({ where: { id: { in: [inRoom.id, common.id] }, status: "ARCHIVED" } }), 2); checks++;
  const logs = await prisma.activityLog.count({ where: { entityType: { in: ["RoomAsset", "RoomAssetRepair"] }, entityId: { in: [inRoom.id, common.id, ...repairs.map((row) => row.id)] } } });
  assert.ok(logs >= 7, `activity logs ${logs}`); checks++;

  // Dọn dữ liệu thử: lưu trữ chi phí, phòng, hạng, tòa vừa tạo.
  await prisma.expense.update({ where: { id: expense.id }, data: { status: "ARCHIVED" } });
  await ok("/api/admin/rooms", { action: "archiveRoom", id: room.id });
  await ok("/api/admin/rooms", { action: "archiveType", id: type.id });
  await ok("/api/admin/rooms", { action: "archiveBuilding", id: building.id });
  console.log(`room assets: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
