// Kiểm thử Homestay Phần 2: tính tiền dự kiến, đặt phòng, chặn trùng / hết phòng, cọc, hủy qua API thật (server 3099, DB local).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-room-bookings.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { estimateStay, stayUnits } from "../apps/web/src/lib/room-pricing";
import { financeReport } from "../apps/web/src/server/services/kv-report-service";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `RB${Date.now()}`;
const H = 3_600_000;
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
async function fails(name: string, body: unknown, text: string) {
  const result = await call("/api/admin/room-bookings", body);
  check(name, result.status === 422 && new RegExp(text).test(result.data.error));
}
/** Giờ Việt Nam "YYYY-MM-DD HH:mm" -> ISO. */
const vn = (value: string) => new Date(`${value.replace(" ", "T")}:00+07:00`);

async function main() {
  // Tính tiền thuần.
  check("1 đêm 14h → 12h hôm sau", stayUnits("NIGHT", vn("2030-01-01 14:00"), vn("2030-01-02 12:00")) === 1);
  check("3 đêm", stayUnits("NIGHT", vn("2030-01-01 14:00"), vn("2030-01-04 12:00")) === 3);
  check("trong ngày vẫn tính 1 đêm", stayUnits("NIGHT", vn("2030-01-01 01:00"), vn("2030-01-01 09:00")) === 1);
  check("giờ làm tròn lên", stayUnits("HOUR", vn("2030-01-01 10:00"), vn("2030-01-01 12:10")) === 3);
  const prices = { standardAdults: 2, standardChildren: 0, priceNight: 800000, priceSession: 500000, priceHour: 100000, extraAdultPrice: 200000, extraChildPrice: 100000 };
  check("phụ thu thêm người theo đêm", estimateStay(prices, "NIGHT", vn("2030-01-01 14:00"), vn("2030-01-03 12:00"), 3, 1).total === 2 * 800000 + 2 * (200000 + 100000));
  check("phụ thu một lần với giờ", estimateStay(prices, "HOUR", vn("2030-01-01 10:00"), vn("2030-01-01 12:00"), 3, 0).total === 200000 + 200000);

  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const type = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}T`, name: `${prefix} Bungalow`, standardAdults: 2, maxAdults: 3, maxChildren: 1, priceNight: 1500000, priceSession: 1000000, priceHour: 150000, extraAdultPrice: 300000 });
  const roomA = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} A`, roomTypeId: type.id, area: "Khu vườn" });
  const roomB = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} B`, roomTypeId: type.id, area: "Khu vườn" });

  // Ngày xa trong tương lai để không đụng dữ liệu khác.
  const day = new Date(Date.now() + 400 * 24 * H).toISOString().slice(0, 10);
  const next = (days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 24 * H).toISOString().slice(0, 10);
  const booking = (extra: Record<string, unknown>) => ({ action: "save", customerName: `${prefix} Khách`, phone: "0900000001", channel: "Điện thoại", roomTypeId: type.id, roomId: null, stayType: "NIGHT", checkInAt: vn(`${day} 14:00`).toISOString(), checkOutAt: vn(`${next(2)} 12:00`).toISOString(), adults: 2, children: 0, ...extra });

  const first = await ok("/api/admin/room-bookings", booking({ roomId: roomA.id, deposit: { amount: 900000, fund: "CASH" } }));
  check("dự kiến 2 đêm", first.estimatedAmount === 3000000);
  const saved = await prisma.roomBooking.findUniqueOrThrow({ where: { id: first.id } });
  const receipt = await prisma.cashVoucher.findUniqueOrThrow({ where: { id: saved.depositVoucherId! } });
  check("thu cọc lập phiếu thu", saved.depositStatus === "HELD" && Number(receipt.amount) === 900000 && receipt.category === "Thu tiền cọc đặt phòng");

  await fails("chặn trùng phòng", booking({ roomId: roomA.id, checkInAt: vn(`${next(1)} 14:00`).toISOString(), checkOutAt: vn(`${next(3)} 12:00`).toISOString() }), "đã có khách");
  await fails("vượt sức chứa", booking({ adults: 4 }), "tối đa 3 người lớn");
  await fails("giờ trả trước giờ nhận", booking({ checkOutAt: vn(`${day} 10:00`).toISOString() }), "phải sau giờ nhận");
  const unassigned = await ok("/api/admin/room-bookings", booking({}));
  await fails("hết phòng của hạng", booking({}), "Hết phòng");
  const adjacent = await ok("/api/admin/room-bookings", booking({ roomId: roomA.id, checkInAt: vn(`${next(2)} 12:00`).toISOString(), checkOutAt: vn(`${next(3)} 12:00`).toISOString() }));
  check("đặt nối tiếp ngay giờ trả", Boolean(adjacent.id));

  const availability = await fetch(`${base}/api/admin/room-bookings/availability?from=${encodeURIComponent(vn(`${day} 14:00`).toISOString())}&to=${encodeURIComponent(vn(`${next(1)} 12:00`).toISOString())}`, { headers: { cookie } }).then((response) => response.json());
  const info = availability.types.find((row: { roomTypeId: string }) => row.roomTypeId === type.id);
  check("phòng trống: 0/2, B chưa ai xếp", info.free === 0 && info.total === 2 && info.freeRooms.length === 1 && info.freeRooms[0].id === roomB.id);

  // Xếp phòng B cho đặt phòng chưa xếp.
  await ok("/api/admin/room-bookings", { ...booking({ roomId: roomB.id }), id: unassigned.id });
  check("xếp phòng", (await prisma.roomBooking.findUniqueOrThrow({ where: { id: unassigned.id } })).roomId === roomB.id);

  await fails("hủy có cọc phải chọn hoàn/giữ", { action: "cancel", id: first.id, reason: null, deposit: null }, "Chọn hoàn cọc");
  await ok("/api/admin/room-bookings", { action: "cancel", id: first.id, reason: "Đổi lịch", deposit: "REFUND" });
  const refund = await prisma.cashVoucher.findFirst({ where: { category: "Hoàn cọc đặt phòng", note: `Hoàn cọc đặt phòng ${saved.code}` } });
  check("hoàn cọc lập phiếu chi", Number(refund?.amount) === 900000 && (await prisma.roomBooking.findUniqueOrThrow({ where: { id: first.id } })).depositStatus === "REFUNDED");
  await fails("không sửa đặt phòng đã hủy", { ...booking({}), id: first.id }, "Chỉ sửa được");

  const todayStart = new Date(Date.parse(`${new Date(Date.now() + 7 * H).toISOString().slice(0, 10)}T00:00:00+07:00`));
  const bounds = { gte: todayStart, lt: new Date(todayStart.getTime() + 24 * H) };
  const otherIncome = async () => (await financeReport(prisma, bounds, null)).lines.find((line) => line.key === "otherIncome")!.total;
  const before = await otherIncome();
  await ok("/api/admin/room-bookings", { action: "deposit", id: unassigned.id, amount: 500000, fund: "BANK" });
  check("phiếu thu cọc không tính thu nhập", (await otherIncome()) === before);
  await ok("/api/admin/room-bookings", { action: "noShow", id: unassigned.id, reason: null, deposit: "FORFEIT" });
  check("khách mất cọc tính thu nhập khác", (await otherIncome()) === before + 500000);

  const page = await fetch(`${base}/admin/front-desk?view=list&from=${day}`, { headers: { cookie } });
  check("trang Lễ tân hiện đặt phòng", page.status === 200 && (await page.text()).includes(adjacent.code));
  for (const view of ["map", "calendar"]) check(`trang Lễ tân ${view}`, (await fetch(`${base}/admin/front-desk?view=${view}&from=${day}`, { headers: { cookie } })).status === 200);

  // Dọn dữ liệu thử: hủy đặt phòng còn lại, ngừng dùng phòng và hạng phòng.
  await ok("/api/admin/room-bookings", { action: "cancel", id: adjacent.id, reason: "Dọn dữ liệu kiểm thử", deposit: null });
  for (const room of [roomA, roomB]) await ok("/api/admin/rooms", { action: "archiveRoom", id: room.id });
  await ok("/api/admin/rooms", { action: "archiveType", id: type.id });
  console.log(`room bookings: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
