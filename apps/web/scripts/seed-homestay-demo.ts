/**
 * Dữ liệu mẫu ngành Homestay: hạng phòng, phòng, bảng giá cuối tuần/lễ, minibar, khách,
 * đặt phòng ở các trạng thái (đang ở, đã trả phòng, sắp đến, đã hủy).
 * Chạy: npx tsx scripts/seed-homestay-demo.ts   (bỏ qua nếu đã có hạng phòng mẫu).
 * Đi qua các hàm nghiệp vụ thật nên có nhật ký, phiếu thu cọc, hóa đơn và phiếu kho như thao tác tay.
 */
import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { upsertCategory, upsertProduct } from "@/server/services/catalog-service";
import { savePriceBook, saveRoom, saveRoomType } from "@/server/services/room-service";
import { addStayItem, checkInBooking, checkOutBooking, closeBooking, saveBooking } from "@/server/services/room-booking-service";

const HOUR = 3_600_000;
/** Ngày cách hôm nay `days` ngày, lúc `hour` giờ Việt Nam. */
function vn(days: number, hour: number) {
  const today = new Date(Date.now() + 7 * HOUR).toISOString().slice(0, 10);
  return new Date(new Date(`${today}T00:00:00+07:00`).getTime() + days * 24 * HOUR + hour * HOUR);
}
const ymd = (date: Date) => new Date(date.getTime() + 7 * HOUR).toISOString().slice(0, 10);

async function main() {
  if (await prisma.roomType.findFirst({ where: { code: { in: ["STD", "DLX", "FAM"] } } })) {
    console.log("Đã có dữ liệu mẫu Homestay, bỏ qua.");
    return;
  }
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  const uid = admin.id;
  const run = <T>(fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>) => prisma.$transaction(fn, { timeout: 30_000 });

  const types = await run(async (tx) => {
    const base = { id: null, amenities: null, branchId: null, extraHourPrice: 80000, extraChildPrice: 80000 };
    const std = await saveRoomType(tx, { ...base, code: "STD", name: "Phòng đôi tiêu chuẩn", standardAdults: 2, standardChildren: 1, maxAdults: 3, maxChildren: 2, priceNight: 650000, priceSession: 450000, priceHour: 120000, extraAdultPrice: 150000, description: "Giường đôi 1m6, cửa sổ, phòng tắm riêng." }, uid);
    const dlx = await saveRoomType(tx, { ...base, code: "DLX", name: "Phòng view đồi", standardAdults: 2, standardChildren: 1, maxAdults: 3, maxChildren: 2, priceNight: 950000, priceSession: 650000, priceHour: 180000, extraAdultPrice: 200000, description: "Ban công nhìn ra đồi, bồn tắm." }, uid);
    const fam = await saveRoomType(tx, { ...base, code: "FAM", name: "Phòng gia đình", standardAdults: 4, standardChildren: 2, maxAdults: 6, maxChildren: 3, priceNight: 1400000, priceSession: 900000, priceHour: 250000, extraAdultPrice: 200000, description: "2 giường đôi, phù hợp nhóm 4–6 người." }, uid);
    return { std: std.id, dlx: dlx.id, fam: fam.id };
  });

  const rooms = await run(async (tx) => {
    const add = async (name: string, roomTypeId: string, area: string, sortOrder: number) => (await saveRoom(tx, { id: null, name, roomTypeId, area, sortOrder, note: null, branchId: null }, uid)).id;
    return {
      r101: await add("Phòng 101", types.std, "Tầng 1", 1),
      r102: await add("Phòng 102", types.std, "Tầng 1", 2),
      r103: await add("Phòng 103", types.std, "Tầng 1", 3),
      r201: await add("Phòng 201", types.dlx, "Tầng 2", 4),
      r202: await add("Phòng 202", types.dlx, "Tầng 2", 5),
      r301: await add("Phòng 301", types.fam, "Tầng 3", 6),
    };
  });

  await run(async (tx) => {
    await savePriceBook(tx, { id: null, name: "Giá cuối tuần", weekdays: [5, 6], startDate: null, endDate: null, priority: 10, branchId: null, items: [
      { roomTypeId: types.std, priceNight: 780000, priceSession: null, priceHour: null },
      { roomTypeId: types.dlx, priceNight: 1150000, priceSession: null, priceHour: null },
      { roomTypeId: types.fam, priceNight: 1700000, priceSession: null, priceHour: null },
    ] }, uid);
    const year = Number(ymd(new Date()).slice(0, 4));
    await savePriceBook(tx, { id: null, name: `Tết Dương lịch ${year + 1}`, weekdays: [], startDate: `${year}-12-30`, endDate: `${year + 1}-01-01`, priority: 20, branchId: null, items: [
      { roomTypeId: types.std, priceNight: 900000, priceSession: null, priceHour: null },
      { roomTypeId: types.dlx, priceNight: 1350000, priceSession: null, priceHour: null },
      { roomTypeId: types.fam, priceNight: 2000000, priceSession: null, priceHour: null },
    ] }, uid);
  });

  const products = await run(async (tx) => {
    const category = await upsertCategory(tx, "create", { name: "Minibar và dịch vụ", slug: "minibar-dich-vu", parentId: null, description: "Đồ uống, đồ ăn nhẹ và dịch vụ cho khách lưu trú", sortOrder: 1, status: "ACTIVE" }, uid);
    const add = async (name: string, sku: string, unit: string, costPrice: number, salePrice: number, stockQuantity: number) =>
      (await upsertProduct(tx, "create", { name, slug: null, sku, categoryId: category.id, shortDescription: null, description: null, costPrice, salePrice, promotionPrice: null, thumbnail: null, status: "ACTIVE", minStock: 10, stockQuantity, metaTitle: null, metaDescription: null, tags: null, unit }, uid)).id;
    return {
      water: await add("Nước suối Lavie 500ml", "MB-NUOC", "Chai", 5000, 15000, 120),
      beer: await add("Bia Hà Nội lon", "MB-BIA", "Lon", 12000, 25000, 96),
      noodle: await add("Mì ly Hảo Hảo", "MB-MILY", "Ly", 8000, 20000, 48),
      snack: await add("Snack khoai tây", "MB-SNACK", "Gói", 9000, 20000, 40),
      laundry: await add("Giặt ủi (kg)", "DV-GIAT", "Kg", 10000, 35000, 999),
      motorbike: await add("Thuê xe máy (ngày)", "DV-XEMAY", "Ngày", 50000, 150000, 10),
    };
  });

  const customers = await run(async (tx) => {
    const add = async (name: string, phone: string) => (await tx.customer.create({ data: { name, phone } })).id;
    return {
      lan: await add("Nguyễn Thị Lan", "0901000001"),
      minh: await add("Trần Quang Minh", "0901000002"),
      hoa: await add("Lê Thu Hòa", "0901000003"),
      tuan: await add("Phạm Anh Tuấn", "0901000004"),
    };
  });

  type Booking = Parameters<typeof saveBooking>[1];
  const booking = (input: Partial<Booking> & Pick<Booking, "roomTypeId" | "checkInAt" | "checkOutAt">): Booking => ({
    id: null, customerId: null, customerName: "", phone: null, channel: "Điện thoại", roomId: null, stayType: "NIGHT", adults: 2, children: 0, note: null, deposit: null, branchId: null, ...input,
  });
  const now = Date.now();

  // 1. Đang ở: nhận phòng 2 giờ trước, trả trưa mai, có cọc và minibar.
  await run(async (tx) => {
    const b = await saveBooking(tx, booking({ customerId: customers.lan, roomTypeId: types.std, roomId: rooms.r101, checkInAt: new Date(now - 2 * HOUR), checkOutAt: vn(1, 12), channel: "Facebook / Zalo", deposit: { amount: 300000, fund: "CASH" } }), uid);
    await checkInBooking(tx, b.id, rooms.r101, uid);
    await addStayItem(tx, b.id, { productId: products.water, unitId: null, quantity: 2 }, uid);
    await addStayItem(tx, b.id, { productId: products.beer, unitId: null, quantity: 3 }, uid);
  });
  // 2. Đang ở phòng gia đình, thuê xe máy.
  await run(async (tx) => {
    const b = await saveBooking(tx, booking({ customerId: customers.tuan, roomTypeId: types.fam, roomId: rooms.r301, checkInAt: new Date(now - 26 * HOUR), checkOutAt: vn(2, 12), adults: 4, children: 2, channel: "OTA", note: "Khách đi Fansipan, cần gọi taxi 6h sáng" }), uid);
    await checkInBooking(tx, b.id, rooms.r301, uid);
    await addStayItem(tx, b.id, { productId: products.motorbike, unitId: null, quantity: 2 }, uid);
  });
  // 3. Đã trả phòng hôm nay (theo giờ): có hóa đơn, doanh thu, phòng chuyển Chưa dọn.
  await run(async (tx) => {
    const b = await saveBooking(tx, booking({ customerId: customers.minh, roomTypeId: types.dlx, roomId: rooms.r201, stayType: "HOUR", checkInAt: new Date(now - 3 * HOUR), checkOutAt: new Date(now + HOUR), channel: "Khách đến trực tiếp" }), uid);
    await checkInBooking(tx, b.id, rooms.r201, uid);
    await addStayItem(tx, b.id, { productId: products.noodle, unitId: null, quantity: 2 }, uid);
    await checkOutBooking(tx, b.id, { paymentMethod: "TRANSFER", discount: 0, amountPaid: null, cashReceived: null, reference: null, branchId: null }, uid);
  });
  // 4–6. Sắp đến: có cọc, chưa xếp phòng, cuối tuần.
  await run(async (tx) => {
    await saveBooking(tx, booking({ customerId: customers.hoa, roomTypeId: types.dlx, roomId: rooms.r202, checkInAt: vn(1, 14), checkOutAt: vn(3, 12), channel: "Website", deposit: { amount: 500000, fund: "BANK" } }), uid);
    await saveBooking(tx, booking({ customerName: "Đoàn Văn Khánh", phone: "0901000005", roomTypeId: types.std, checkInAt: vn(2, 14), checkOutAt: vn(3, 12), adults: 1 }), uid);
    const friday = (5 - new Date(vn(0, 12).getTime() + 7 * HOUR).getUTCDay() + 7) % 7 || 7;
    await saveBooking(tx, booking({ customerName: "Võ Thị Mai", phone: "0901000006", roomTypeId: types.std, roomId: rooms.r102, checkInAt: vn(friday, 14), checkOutAt: vn(friday + 2, 12), adults: 2, children: 1, channel: "Facebook / Zalo" }), uid);
  });
  // 7. Đã hủy.
  await run(async (tx) => {
    const b = await saveBooking(tx, booking({ customerName: "Hoàng Gia Bảo", phone: "0901000007", roomTypeId: types.std, checkInAt: vn(4, 14), checkOutAt: vn(5, 12) }), uid);
    await closeBooking(tx, b.id, "CANCELLED", "Khách đổi lịch trình", null, uid);
  });

  console.log("Đã nạp dữ liệu mẫu Homestay: 3 hạng phòng, 6 phòng, 2 bảng giá, 6 hàng minibar/dịch vụ, 4 khách, 7 đặt phòng.");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
