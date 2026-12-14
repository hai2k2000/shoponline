// Kiểm thử Homestay Phần 3: nhận phòng, dịch vụ trong phòng, trả phòng lập hóa đơn, trừ / hoàn cọc, dọn phòng (server 3099, DB local).
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-room-checkout.ts
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { checkoutCharge } from "../apps/web/src/lib/room-pricing";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `RC${Date.now()}`;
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
const booking = (body: unknown) => ok("/api/admin/room-bookings", body);
async function fails(name: string, body: unknown, text: string) {
  const result = await call("/api/admin/room-bookings", body);
  check(name, result.status >= 400 && new RegExp(text).test(result.data.error));
}

async function main() {
  const type = { standardAdults: 2, standardChildren: 0, priceNight: 1000000, priceSession: 600000, priceHour: 120000, extraAdultPrice: 200000, extraChildPrice: 0, extraHourPrice: 50000 };
  const night = { stayType: "NIGHT" as const, checkInAt: vn("2030-01-01 14:00"), checkOutAt: vn("2030-01-02 12:00"), checkedInAt: vn("2030-01-01 13:00"), adults: 2, children: 0 };
  check("trả đúng giờ, trong 15 phút: không phụ thu", checkoutCharge(type, night, vn("2030-01-02 12:10")).total === 1000000);
  const late = checkoutCharge(type, night, vn("2030-01-02 13:30"));
  check("trễ 1,5 giờ: phụ thu 2 giờ", late.lateHours === 2 && late.total === 1100000);
  const hourly = checkoutCharge(type, { ...night, stayType: "HOUR", checkedInAt: vn("2030-01-01 10:00") }, vn("2030-01-01 12:20"));
  check("theo giờ: tính giờ thực ở", hourly.units === 3 && hourly.lateFee === 0 && hourly.total === 360000);
  check("thêm người tính theo đêm", checkoutCharge(type, { ...night, adults: 3 }, vn("2030-01-02 12:00")).total === 1200000);

  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const roomType = await ok("/api/admin/rooms", { action: "saveType", code: `${prefix}T`, name: `${prefix} Phòng VIP`, standardAdults: 2, maxAdults: 3, priceNight: 1000000, priceSession: 600000, priceHour: 120000, extraHourPrice: 50000 });
  const roomA = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} A`, roomTypeId: roomType.id, area: "Nhà chính" });
  const roomB = await ok("/api/admin/rooms", { action: "saveRoom", name: `${prefix} B`, roomTypeId: roomType.id, area: "Nhà chính" });
  const sku = `${prefix}-NUOC`;
  const form = new URLSearchParams({ mode: "create", name: `${prefix} Nước suối`, sku, status: "ACTIVE", costPrice: "5000", salePrice: "15000", promotionPrice: "", stockQuantity: "20", minStock: "0", sessionToken: cookie.split("=")[1] });
  assert.equal((await fetch(base + "/api/admin/products", { method: "POST", redirect: "manual", headers: { cookie }, body: form })).status, 303);
  const water = await prisma.product.findUniqueOrThrow({ where: { sku }, include: { inventory: true } });
  const stockBefore = water.inventory!.quantity;

  const today = new Date(Date.now() + 7 * H).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 24 * H).toISOString().slice(0, 10);
  const stay = { action: "save", customerName: `${prefix} Khách`, phone: "0900000002", channel: "Khách đến trực tiếp", roomTypeId: roomType.id, stayType: "NIGHT", checkInAt: new Date(Date.now() - H).toISOString(), checkOutAt: vn(`${tomorrow} 12:00`).toISOString(), adults: 2, children: 0 };
  const first = await booking({ ...stay, roomId: roomA.id, deposit: { amount: 300000, fund: "CASH" } });
  const second = await booking({ ...stay, roomId: null });

  await fails("nhận phòng chưa xếp phòng", { action: "checkIn", id: second.id, roomId: null }, "Chọn phòng");
  await fails("nhận phòng đã có người đặt", { action: "checkIn", id: second.id, roomId: roomA.id }, "đã được đặt");
  await fails("thêm dịch vụ khi chưa nhận phòng", { action: "addItem", id: first.id, productId: water.id, quantity: 1 }, "Chỉ thêm dịch vụ");
  const checkedIn = await booking({ action: "checkIn", id: first.id, roomId: null });
  check("nhận phòng", checkedIn.roomName === roomA.name && (await prisma.roomBooking.findUniqueOrThrow({ where: { id: first.id } })).status === "CHECKED_IN");
  await fails("không sửa đặt phòng đang ở", { ...stay, id: first.id, roomId: roomA.id }, "Chỉ sửa được");
  await fails("không hủy đặt phòng đang ở", { action: "cancel", id: first.id, reason: null, deposit: "REFUND" }, "Chỉ hủy được");

  await booking({ action: "addItem", id: first.id, productId: water.id, quantity: 2 });
  await booking({ action: "addItem", id: first.id, productId: water.id, quantity: 1 });
  const items = await prisma.roomBookingItem.findMany({ where: { bookingId: first.id } });
  check("cộng dồn dịch vụ", items.length === 1 && items[0].quantity === 3 && Number(items[0].price) === 15000);
  const extra = await booking({ action: "addItem", id: first.id, productId: water.id, unitId: null, quantity: 1 }).then(() => prisma.roomBookingItem.findFirstOrThrow({ where: { bookingId: first.id } }));
  await prisma.roomBookingItem.update({ where: { id: extra.id }, data: { quantity: 3 } });
  const tmp = await prisma.roomBookingItem.create({ data: { bookingId: first.id, productId: water.id, productName: water.name, unitName: "Chai", quantity: 9, price: 1 } });
  await booking({ action: "removeItem", itemId: tmp.id });
  check("bỏ dịch vụ", (await prisma.roomBookingItem.count({ where: { bookingId: first.id } })) === 1);

  const out = await booking({ action: "checkOut", id: first.id, paymentMethod: "CASH", discount: 0, amountPaid: null, cashReceived: null, reference: null });
  const saved = await prisma.roomBooking.findUniqueOrThrow({ where: { id: first.id } });
  const nights = Number(saved.estimatedAmount) / 1000000;
  check("hóa đơn = tiền phòng + dịch vụ", out.total === nights * 1000000 + 45000);
  check("trừ cọc vào hóa đơn", out.prepaid === 300000 && out.paid === out.total - 300000 && out.depositRefund === 0);
  const order = await prisma.order.findUniqueOrThrow({ where: { id: out.orderId }, include: { items: { include: { product: { select: { sku: true } } } }, payments: true } });
  check("đơn hoàn tất, có dòng tiền phòng", order.orderStatus === "COMPLETED" && order.items.some((item) => item.product?.sku === `ROOM-${roomType.id}`));
  check("thanh toán ghi trừ cọc", order.payments.some((payment) => payment.method === "DEPOSIT" && Number(payment.amount) === 300000));
  check("đặt phòng đã trả, cọc đã trừ, gắn hóa đơn", saved.status === "CHECKED_OUT" && saved.depositStatus === "APPLIED" && saved.orderId === out.orderId);
  check("phòng chuyển Chưa dọn", (await prisma.room.findUniqueOrThrow({ where: { id: roomA.id } })).cleanStatus === "DIRTY");
  const stockAfter = (await prisma.inventory.findUniqueOrThrow({ where: { productId: water.id } })).quantity;
  check("trừ tồn kho minibar", stockBefore - stockAfter === 3);

  await booking({ action: "setClean", roomId: roomA.id, clean: true });
  check("lễ tân báo đã dọn", (await prisma.room.findUniqueOrThrow({ where: { id: roomA.id } })).cleanStatus === "CLEAN");

  // Cọc lớn hơn hóa đơn: hoàn phần dư.
  await booking({ action: "cancel", id: second.id, reason: "Dọn dữ liệu kiểm thử", deposit: null });
  const hourBooking = await booking({ ...stay, stayType: "HOUR", roomId: roomB.id, checkInAt: new Date(Date.now() - 10 * 60_000).toISOString(), checkOutAt: new Date(Date.now() + 2 * H).toISOString(), deposit: { amount: 500000, fund: "BANK" } });
  await booking({ action: "checkIn", id: hourBooking.id, roomId: null });
  const hourOut = await booking({ action: "checkOut", id: hourBooking.id, paymentMethod: "TRANSFER", discount: 0, amountPaid: null, cashReceived: null, reference: null });
  check("theo giờ ở dưới 1 giờ tính 1 giờ", hourOut.total === 120000);
  const refund = await prisma.cashVoucher.findFirst({ where: { category: "Hoàn cọc đặt phòng", note: { contains: hourOut.orderCode } } });
  check("hoàn phần cọc dư", hourOut.depositRefund === 380000 && Number(refund?.amount) === 380000 && refund?.fund === "BANK");

  // Chia thanh toán: tiền mặt + chuyển khoản, mỗi phần một dòng thanh toán.
  const splitBooking = await booking({ ...stay, stayType: "HOUR", roomId: roomA.id, checkInAt: new Date(Date.now() - 10 * 60_000).toISOString(), checkOutAt: new Date(Date.now() + 2 * H).toISOString() });
  await booking({ action: "checkIn", id: splitBooking.id, roomId: null });
  const splitOut = { action: "checkOut", id: splitBooking.id, paymentMethod: "CASH", discount: 0, amountPaid: null, cashReceived: null, reference: null };
  await fails("chia thanh toán cần 2 hình thức", { ...splitOut, splits: [{ method: "CASH", amount: 120000 }, { method: "CARD", amount: 0 }] }, "ít nhất 2");
  await fails("chia thanh toán vượt số cần thu", { ...splitOut, splits: [{ method: "CASH", amount: 100000 }, { method: "TRANSFER", amount: 100000 }] }, "không hợp lệ");
  const splitDone = await booking({ ...splitOut, splits: [{ method: "CASH", amount: 50000 }, { method: "TRANSFER", amount: 70000 }] });
  const splitPayments = await prisma.paymentTransaction.findMany({ where: { orderId: splitDone.orderId }, orderBy: { method: "asc" } });
  check("chia thanh toán ghi 2 dòng", splitDone.total === 120000 && splitDone.paid === 120000 && splitDone.debt === 0 && splitDone.change === 0
    && splitPayments.map((payment) => `${payment.method}:${Number(payment.amount)}`).join(",") === "CASH:50000,TRANSFER:70000");

  // Chia thanh toán ở quầy POS: dùng chung createPosSale.
  const posSale = (await ok("/api/admin/pos", { items: [{ productId: water.id, quantity: 1 }], paymentMethod: "CASH", amountPaid: 15000, cashReceived: null, splits: [{ method: "CASH", amount: 5000 }, { method: "CARD", amount: 10000 }] })).sale;
  const posPayments = await prisma.paymentTransaction.findMany({ where: { orderId: posSale.orderId }, orderBy: { method: "asc" } });
  check("POS chia thanh toán", posSale.total === 15000 && posSale.debt === 0 && posSale.splits.length === 2
    && posPayments.map((payment) => `${payment.method}:${Number(payment.amount)}`).join(",") === "CARD:10000,CASH:5000");

  const pos = await fetch(base + "/admin/pos", { headers: { cookie } }).then((response) => response.text());
  check("tiền phòng không hiện ở thu ngân", !pos.includes(`Tiền phòng ${prefix}`));
  const desk = await fetch(`${base}/admin/front-desk?view=list`, { headers: { cookie } });
  check("trang Lễ tân", desk.status === 200);

  for (const room of [roomA, roomB]) await ok("/api/admin/rooms", { action: "archiveRoom", id: room.id });
  await ok("/api/admin/rooms", { action: "archiveType", id: roomType.id });
  console.log(`room checkout: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
