/**
 * Dữ liệu mẫu ngành Homestay (theo bộ mẫu của KiotViet Hotel):
 * 4 hạng phòng x 4 phòng, bảng giá cuối tuần/lễ, 10 hàng minibar + 10 dịch vụ, nhà cung cấp và phiếu nhập,
 * khách, 2 tuần lịch sử lưu trú có hóa đơn, chi phí, và tình trạng hôm nay (đang ở, sắp đến, đã hủy, chưa dọn).
 * Chạy: npm run seed:homestay-demo --workspace apps/web   (bỏ qua nếu đã có hạng phòng mẫu).
 * Đi qua các hàm nghiệp vụ thật (nhật ký, phiếu thu, hóa đơn, phiếu kho như thao tác tay); phần lịch sử
 * được tạo ở hiện tại rồi lùi toàn bộ mốc thời gian của các bản ghi vừa tạo về đúng ngày.
 */
import "dotenv/config";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { upsertCategory, upsertProduct } from "@/server/services/catalog-service";
import { createExpense } from "@/server/services/expense-service";
import { savePurchase } from "@/server/services/purchase-service";
import { saveRecipe } from "@/server/services/recipe-service";
import { addStayItem, checkInBooking, checkOutBooking, closeBooking, saveBooking } from "@/server/services/room-booking-service";
import { addRepair, saveAsset, setAssetCondition } from "@/server/services/room-asset-service";
import { saveBuilding, savePriceBook, saveRoom, saveRoomType, setRoomClean } from "@/server/services/room-service";
import { createSupplier } from "@/server/services/supplier-service";

type Tx = Prisma.TransactionClient;
type Booking = Parameters<typeof saveBooking>[1];
const HOUR = 3_600_000;
const TYPE_CODES = ["Double", "Family", "Bungalow", "Vip"];
/** Ba tòa ở ba địa chỉ; phòng theo [tòa, hạng phòng, tầng, tên]. Bungalow là hạng riêng của khu vườn. */
const BUILDINGS = [
  { key: "a", name: "Tòa A - Trung tâm", address: "12 Thạch Sơn, thị xã Sa Pa, Lào Cai", phone: "0901000101", note: "Lễ tân chính, nhận khách 24/7." },
  { key: "b", name: "Tòa B - Đồi Mây", address: "45 Mường Hoa, thị xã Sa Pa, Lào Cai", phone: "0901000102", note: "Phòng VIP view thung lũng, cách tòa A 1,5 km." },
  { key: "c", name: "Khu vườn Bungalow", address: "Thôn Lao Chải, San Sả Hồ, Sa Pa", phone: "0901000103", note: "Nhà gỗ riêng, có chỗ đỗ ô tô." },
] as const;
const LAYOUT: Array<["a" | "b" | "c", "double" | "family" | "bungalow" | "vip", string, string[]]> = [
  ["a", "double", "Tầng 1", ["101", "102", "103", "104"]],
  ["a", "family", "Tầng 2", ["201", "202", "203", "204"]],
  ["b", "vip", "Tầng 3", ["301", "302", "303", "304"]],
  ["c", "bungalow", "Khu vườn", ["B1", "B2", "B3", "B4"]],
];

async function createBuildings(tx: Tx, uid: string) {
  const ids: Record<string, string> = {};
  let order = 0;
  for (const { key, ...data } of BUILDINGS) ids[key] = (await saveBuilding(tx, { id: null, ...data, sortOrder: ++order, branchId: null }, uid)).id;
  return ids;
}

/** Bản demo cũ (trước khi có tòa nhà): tạo tòa rồi gán phòng có sẵn vào tòa, giữ nguyên lịch sử. */
async function upgradeToBuildings(uid: string) {
  if (await prisma.roomBuilding.count()) return false;
  await run(async (tx) => {
    const ids = await createBuildings(tx, uid);
    const bungalow = await tx.roomType.findUnique({ where: { code: "Bungalow" } });
    if (bungalow) await tx.roomType.update({ where: { id: bungalow.id }, data: { buildingId: ids.c } });
    for (const [building, , area, names] of LAYOUT) {
      for (const name of names) {
        const room = await tx.room.findFirst({ where: { name: `Phòng ${name}`, status: "ACTIVE", buildingId: null } });
        if (room) await saveRoom(tx, { id: room.id, name: room.name, roomTypeId: room.roomTypeId, buildingId: ids[building], area, sortOrder: room.sortOrder, note: room.note, branchId: room.branchId }, uid);
      }
    }
  });
  return true;
}

const run = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });

/** Ngày cách hôm nay `days` ngày, lúc `hour` giờ Việt Nam. */
function vn(days: number, hour: number) {
  const today = new Date(Date.now() + 7 * HOUR).toISOString().slice(0, 10);
  return new Date(new Date(`${today}T00:00:00+07:00`).getTime() + days * 24 * HOUR + hour * HOUR);
}

/**
 * Chạy `fn` ở hiện tại rồi lùi mọi mốc thời gian của các bản ghi vừa tạo đi `days` ngày,
 * để có lịch sử thật (hóa đơn, phiếu thu, phiếu kho, nhật ký) ở các ngày trước.
 */
async function inPast<T>(days: number, fn: (tx: Tx) => Promise<T>) {
  return run(async (tx) => {
    const [{ mark }] = await tx.$queryRaw<Array<{ mark: string }>>`SELECT COALESCE(max("createdAt")::text, '-infinity') AS mark FROM "ActivityLog"`;
    const result = await fn(tx);
    const columns = await tx.$queryRaw<Array<{ table_name: string; column_name: string }>>`
      SELECT c.table_name, c.column_name FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.data_type LIKE 'timestamp%'
        AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema = 'public' AND k.table_name = c.table_name AND k.column_name = 'createdAt')`;
    const byTable = new Map<string, string[]>();
    for (const { table_name, column_name } of columns) byTable.set(table_name, [...(byTable.get(table_name) || []), column_name]);
    for (const [table, cols] of byTable) {
      const set = cols.map((col) => `"${col}" = "${col}" - make_interval(days => ${Math.trunc(days)})`).join(", ");
      await tx.$executeRawUnsafe(`UPDATE "${table}" SET ${set} WHERE "createdAt" > $1::timestamp`, mark);
    }
    return result;
  });
}

/** Tài sản theo hạng phòng: [nhóm, tên, số lượng, tổng giá trị]. */
const ROOM_ASSETS: Record<string, Array<[string, string, number, number]>> = {
  double: [["Điện lạnh", "Điều hòa Daikin 9000BTU", 1, 7_500_000], ["Điện tử", "Smart TV Samsung 43 inch", 1, 6_900_000], ["Nội thất", "Giường đôi gỗ sồi 1m8", 1, 5_500_000], ["Điện lạnh", "Tủ lạnh mini Aqua 50L", 1, 3_200_000], ["Thiết bị vệ sinh", "Bình nóng lạnh Ariston 30L", 1, 2_800_000]],
  family: [["Điện lạnh", "Điều hòa Daikin 12000BTU", 1, 9_500_000], ["Điện tử", "Smart TV Samsung 50 inch", 1, 9_200_000], ["Nội thất", "Giường đôi gỗ sồi 1m6", 2, 9_000_000], ["Điện lạnh", "Tủ lạnh mini Aqua 50L", 1, 3_200_000], ["Thiết bị vệ sinh", "Bình nóng lạnh Ariston 30L", 1, 2_800_000]],
  vip: [["Điện lạnh", "Điều hòa Daikin 12000BTU", 1, 9_500_000], ["Điện tử", "Smart TV Sony 55 inch", 1, 14_500_000], ["Nội thất", "Giường King 2m", 1, 12_000_000], ["Thiết bị vệ sinh", "Bồn tắm nằm Caesar", 1, 18_000_000], ["Điện lạnh", "Tủ lạnh mini Aqua 90L", 1, 4_500_000], ["Điện tử", "Máy sấy tóc Panasonic", 1, 650_000]],
  bungalow: [["Điện lạnh", "Điều hòa Daikin 9000BTU", 1, 7_500_000], ["Điện tử", "Smart TV Samsung 43 inch", 1, 6_900_000], ["Nội thất", "Giường đôi gỗ thông 1m8", 1, 6_200_000], ["Thiết bị vệ sinh", "Bình nóng lạnh Ariston 30L", 1, 2_800_000], ["Điện tử", "Quạt trần KDK", 1, 2_400_000]],
};
const COMMON_ASSETS: Record<string, Array<[string, string, number, number]>> = {
  a: [["Thiết bị giặt", "Máy giặt công nghiệp Electrolux 15kg", 1, 25_000_000], ["Điện tử", "Bộ wifi mesh TP-Link", 4, 6_000_000], ["Điện tử", "Camera an ninh Hikvision", 8, 12_000_000], ["Phòng cháy", "Bình chữa cháy CO2 5kg", 10, 3_500_000]],
  b: [["Thiết bị giặt", "Máy giặt LG 10kg", 1, 9_000_000], ["Điện", "Máy phát điện Honda 7kVA", 1, 35_000_000], ["Phòng cháy", "Bình chữa cháy CO2 5kg", 4, 1_400_000]],
  c: [["Ngoại thất", "Bộ bàn ghế sân vườn gỗ teak", 6, 18_000_000], ["Điện", "Máy bơm nước Panasonic", 1, 4_500_000], ["Ngoại thất", "Đèn sân vườn năng lượng mặt trời", 12, 3_600_000]],
};

/** Tài sản và lịch sử sửa chữa mẫu (chỉ nạp khi chưa có tài sản nào). */
async function seedAssets(uid: string) {
  if (await prisma.roomAsset.count()) return false;
  const buildings = await prisma.roomBuilding.findMany({ where: { status: "ACTIVE", name: { in: BUILDINGS.map((item) => item.name) } } });
  const buildingId = (key: string) => buildings.find((item) => item.name === BUILDINGS.find((spec) => spec.key === key)?.name)?.id ?? null;
  const find = (tx: Tx, room: string, code: string) => tx.roomAsset.findFirstOrThrow({ where: { room: { name: room }, name: { contains: code } } });
  await inPast(15, async (tx) => {
    let month = 0;
    for (const [building, type, , names] of LAYOUT) {
      for (const name of names) {
        const room = await tx.room.findFirst({ where: { name: `Phòng ${name}`, status: "ACTIVE", buildingId: buildingId(building) } });
        if (!room) continue;
        for (const [group, title, quantity, value] of ROOM_ASSETS[type]) {
          await saveAsset(tx, { id: null, code: null, name: title, group, roomId: room.id, buildingId: null, quantity, value, purchaseDate: new Date(`2025-${String((month++ % 9) + 3).padStart(2, "0")}-15T00:00:00+07:00`), note: null, branchId: null }, uid);
        }
      }
    }
    for (const [key, list] of Object.entries(COMMON_ASSETS)) {
      if (!buildingId(key)) continue;
      for (const [group, title, quantity, value] of list) await saveAsset(tx, { id: null, code: null, name: title, group, roomId: null, buildingId: buildingId(key), quantity, value, purchaseDate: new Date("2025-02-20T00:00:00+07:00"), note: null, branchId: null }, uid);
    }
  });
  // Sửa chữa đã xong ở các ngày trước: chi phí vào Chi phí đúng ngày.
  await inPast(8, async (tx) => {
    const asset = await find(tx, "Phòng 102", "Điều hòa");
    await setAssetCondition(tx, asset.id, "BROKEN", "Khách báo điều hòa không lạnh", uid);
    await addRepair(tx, { assetId: asset.id, description: "Nạp gas, vệ sinh dàn lạnh", vendor: "Điện lạnh Sa Pa", cost: 650_000, fixed: true }, uid);
  });
  await inPast(5, async (tx) => {
    const asset = await tx.roomAsset.findFirstOrThrow({ where: { roomId: null, name: { contains: "Máy phát điện" } } });
    await addRepair(tx, { assetId: asset.id, description: "Bảo dưỡng định kỳ, thay dầu, lọc gió", vendor: "Honda Lào Cai", cost: 1_200_000, fixed: true }, uid);
  });
  // Hiện tại: 1 TV hỏng chờ sửa, 1 bình nóng lạnh đang sửa.
  await run(async (tx) => {
    await setAssetCondition(tx, (await find(tx, "Phòng 203", "Smart TV")).id, "BROKEN", "Mất tiếng, màn hình chập chờn", uid);
    const heater = await find(tx, "Phòng B2", "Bình nóng lạnh");
    await setAssetCondition(tx, heater.id, "BROKEN", "Không nóng", uid);
    await addRepair(tx, { assetId: heater.id, description: "Thay thanh đốt, chờ linh kiện rơ-le", vendor: "Điện nước Hoàng Liên", cost: 350_000, fixed: false }, uid);
  });
  return true;
}

async function main() {
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  const uid = admin.id;
  if (await prisma.roomType.findFirst({ where: { code: { in: TYPE_CODES } } })) {
    if (await upgradeToBuildings(uid)) console.log("Đã gán phòng mẫu vào 3 tòa nhà.");
    console.log(await seedAssets(uid) ? "Đã nạp tài sản mẫu và lịch sử sửa chữa." : "Đã có dữ liệu mẫu Homestay, bỏ qua.");
    return;
  }

  // Phòng và giá: dựng từ 15 ngày trước để báo cáo công suất có đủ số phòng.
  const setup = await inPast(15, async (tx) => {
    const buildings = await createBuildings(tx, uid);
    const base = { id: null, amenities: "Wifi, điều hòa, nóng lạnh, TV", branchId: null, extraHourPrice: 80000, extraChildPrice: 100000 };
    const types = {
      double: (await saveRoomType(tx, { ...base, code: "Double", name: "Phòng đôi", standardAdults: 2, standardChildren: 1, maxAdults: 3, maxChildren: 2, priceNight: 800000, priceSession: 500000, priceHour: 100000, extraAdultPrice: 150000, description: "Giường đôi 1m8, cửa sổ, phòng tắm riêng." }, uid)).id,
      family: (await saveRoomType(tx, { ...base, code: "Family", name: "Phòng gia đình", standardAdults: 4, standardChildren: 2, maxAdults: 6, maxChildren: 3, priceNight: 1200000, priceSession: 800000, priceHour: 120000, extraAdultPrice: 200000, description: "2 giường đôi, phù hợp nhóm 4–6 người." }, uid)).id,
      bungalow: (await saveRoomType(tx, { ...base, buildingId: buildings.c, code: "Bungalow", name: "Bungalow", standardAdults: 2, standardChildren: 2, maxAdults: 3, maxChildren: 2, priceNight: 1500000, priceSession: 1000000, priceHour: 150000, extraAdultPrice: 200000, description: "Nhà gỗ riêng trong vườn, hiên ngắm đồi." }, uid)).id,
      vip: (await saveRoomType(tx, { ...base, code: "Vip", name: "Phòng VIP", standardAdults: 2, standardChildren: 2, maxAdults: 4, maxChildren: 2, priceNight: 2000000, priceSession: 1400000, priceHour: 200000, extraAdultPrice: 250000, description: "Ban công view thung lũng, bồn tắm, minibar miễn phí." }, uid)).id,
    };
    const rooms: Record<string, string[]> = { double: [], family: [], bungalow: [], vip: [] };
    let order = 0;
    for (const [building, type, area, names] of LAYOUT) {
      for (const name of names) rooms[type].push((await saveRoom(tx, { id: null, name: `Phòng ${name}`, roomTypeId: types[type], buildingId: buildings[building], area, sortOrder: ++order, note: null, branchId: null }, uid)).id);
    }
    const priceItems = (rate: number) => [
      { roomTypeId: types.double, priceNight: Math.round(800000 * rate), priceSession: null, priceHour: null },
      { roomTypeId: types.family, priceNight: Math.round(1200000 * rate), priceSession: null, priceHour: null },
      { roomTypeId: types.bungalow, priceNight: Math.round(1500000 * rate), priceSession: null, priceHour: null },
      { roomTypeId: types.vip, priceNight: Math.round(2000000 * rate), priceSession: null, priceHour: null },
    ];
    await savePriceBook(tx, { id: null, name: "Giá cuối tuần", weekdays: [5, 6], startDate: null, endDate: null, priority: 10, branchId: null, items: priceItems(1.2) }, uid);
    const year = Number(new Date(Date.now() + 7 * HOUR).toISOString().slice(0, 4));
    await savePriceBook(tx, { id: null, name: `Tết Dương lịch ${year + 1}`, weekdays: [], startDate: `${year}-12-30`, endDate: `${year + 1}-01-01`, priority: 20, branchId: null, items: priceItems(1.4) }, uid);

    // Hàng hóa: minibar (quản lý tồn) và dịch vụ (không quản lý tồn), như mẫu KiotViet Hotel.
    const minibar = await upsertCategory(tx, "create", { name: "Minibar", slug: "minibar", parentId: null, description: "Đồ uống, đồ ăn nhẹ trong phòng", sortOrder: 1, status: "ACTIVE" }, uid);
    const services = await upsertCategory(tx, "create", { name: "Dịch vụ", slug: "dich-vu-luu-tru", parentId: null, description: "Dịch vụ cho khách lưu trú", sortOrder: 2, status: "ACTIVE" }, uid);
    const product = async (categoryId: string, name: string, sku: string, unit: string, costPrice: number, salePrice: number, service: boolean) => {
      const row = await upsertProduct(tx, "create", { name, slug: null, sku, categoryId, shortDescription: null, description: null, costPrice, salePrice, promotionPrice: null, thumbnail: null, status: "ACTIVE", minStock: service ? 0 : 10, stockQuantity: 0, metaTitle: null, metaDescription: null, tags: null, unit }, uid);
      if (service) await saveRecipe(tx, row.id, { productType: "SERVICE", components: [] }, uid);
      return row.id;
    };
    const goods = {
      revive: await product(minibar.id, "Revive", "MB-REVIVE", "Lon", 20000, 25000, false),
      coca: await product(minibar.id, "Coca-Cola", "MB-COCA", "Lon", 18000, 20000, false),
      water: await product(minibar.id, "Nước khoáng", "MB-NUOC", "Chai", 13000, 15000, false),
      sprite: await product(minibar.id, "Sprite", "MB-SPRITE", "Lon", 17000, 20000, false),
      cake: await product(minibar.id, "Bánh bông lan", "MB-BANH", "Chiếc", 14000, 15000, false),
      noodle: await product(minibar.id, "Mỳ tôm", "MB-MY", "Hộp", 12000, 15000, false),
      beerHn: await product(minibar.id, "Bia Hà Nội", "MB-BIAHN", "Lon", 20000, 25000, false),
      heineken: await product(minibar.id, "Bia Heineken", "MB-HEINEKEN", "Lon", 25000, 35000, false),
      beef: await product(minibar.id, "Thịt bò khô", "MB-BOKHO", "Gói", 30000, 80000, false),
      chips: await product(minibar.id, "Bim bim Lays", "MB-LAYS", "Gói", 10000, 30000, false),
    };
    const svc = {
      laundry: await product(services.id, "Giặt khô là hơi", "DV-GIAT", "Lần", 48000, 50000, true),
      airport: await product(services.id, "Đưa đón sân bay", "DV-SANBAY", "Lượt", 191000, 200000, true),
      haircut: await product(services.id, "Cắt tóc", "DV-CATTOC", "Lần", 0, 100000, true),
      sauna: await product(services.id, "Xông hơi", "DV-XONGHOI", "Lần", 0, 400000, true),
      massage: await product(services.id, "Massage", "DV-MASSAGE", "Lần", 0, 700000, true),
      motorbike: await product(services.id, "Thuê xe máy", "DV-XEMAY", "Ngày", 0, 150000, true),
      car: await product(services.id, "Thuê ô tô", "DV-OTO", "Ngày", 0, 2000000, true),
      babysit: await product(services.id, "Trông trẻ", "DV-TRONGTRE", "Ngày", 0, 500000, true),
      fishing: await product(services.id, "Câu cá", "DV-CAUCA", "Lượt", 0, 200000, true),
      golf: await product(services.id, "Đánh golf", "DV-GOLF", "Ngày", 0, 3000000, true),
    };

    const supplier = async (name: string, phone: string, address: string) =>
      (await createSupplier(tx, { name, phone, email: null, address, taxCode: null, note: null, status: "ACTIVE" }, uid)).id;
    const suppliers = {
      drinks: await supplier("Đại lý nước giải khát Minh Phát", "0912000001", "Thị xã Sa Pa, Lào Cai"),
      food: await supplier("Tạp hóa sỉ Hoàng Long", "0912000002", "TP Lào Cai"),
    };

    const customers: string[] = [];
    for (const [name, phone] of [
      ["Nguyễn Thị Lan", "0901000001"], ["Trần Quang Minh", "0901000002"], ["Lê Thu Hòa", "0901000003"], ["Phạm Anh Tuấn", "0901000004"],
      ["Đỗ Hải Yến", "0901000005"], ["Vũ Đức Thắng", "0901000006"], ["Bùi Ngọc Ánh", "0901000007"], ["Hoàng Gia Bảo", "0901000008"],
    ]) customers.push((await tx.customer.create({ data: { name, phone } })).id);
    return { types, rooms, goods, svc, suppliers, customers };
  });
  const { types, rooms, goods, svc, suppliers, customers } = setup;

  // Nhập hàng minibar: một phiếu trả đủ, một phiếu còn nợ nhà cung cấp.
  await inPast(14, (tx) => savePurchase(tx, { id: null, supplierId: suppliers.drinks, discount: 0, shippingFee: 50000, expectedAt: null, note: "Nhập đồ uống đầu kỳ", receive: { paidAmount: 6_098_000, fund: "CASH" }, items: [
    { productId: goods.revive, quantity: 48, costPrice: 20000 }, { productId: goods.coca, quantity: 48, costPrice: 18000 },
    { productId: goods.water, quantity: 96, costPrice: 13000 }, { productId: goods.sprite, quantity: 48, costPrice: 17000 },
    { productId: goods.beerHn, quantity: 48, costPrice: 20000 }, { productId: goods.heineken, quantity: 48, costPrice: 25000 },
  ] }, uid, null));
  await inPast(9, (tx) => savePurchase(tx, { id: null, supplierId: suppliers.food, discount: 0, shippingFee: 0, expectedAt: null, note: "Nhập đồ ăn nhẹ", receive: { paidAmount: 1_000_000, fund: "BANK" }, items: [
    { productId: goods.cake, quantity: 40, costPrice: 14000 }, { productId: goods.noodle, quantity: 48, costPrice: 12000 },
    { productId: goods.beef, quantity: 20, costPrice: 30000 }, { productId: goods.chips, quantity: 40, costPrice: 10000 },
  ] }, uid, null));

  const booking = (input: Partial<Booking> & Pick<Booking, "roomTypeId" | "checkInAt" | "checkOutAt">): Booking => ({
    id: null, customerId: null, customerName: "", phone: null, channel: "Khách đến trực tiếp", roomId: null, stayType: "NIGHT", adults: 2, children: 0, note: null, deposit: null, branchId: null, ...input,
  });
  const typeKeys = ["double", "family", "bungalow", "vip"] as const;
  const channels = ["Khách đến trực tiếp", "Điện thoại", "Facebook / Zalo", "OTA", "Website"];
  const payments = ["CASH", "TRANSFER", "CARD", "TRANSFER"] as const;
  const extras = [[goods.water, 2], [goods.beerHn, 4], [goods.noodle, 2], [svc.motorbike, 1], [goods.coca, 2], [svc.laundry, 1], [goods.heineken, 3], [svc.massage, 2], [goods.chips, 1], [svc.airport, 1]] as const;

  /** Một lượt ở đã trả phòng: đặt, nhận phòng, dùng dịch vụ, trả phòng, dọn phòng. */
  async function stay(tx: Tx, n: number, nights: number, stayType: Booking["stayType"] = "NIGHT") {
    const type = typeKeys[n % 4];
    const roomId = rooms[type][Math.floor(n / 4) % 4];
    const now = Date.now();
    const hours = stayType === "HOUR" ? 3 : stayType === "SESSION" ? 5 : nights * 24 - 2;
    const b = await saveBooking(tx, booking({
      customerId: n % 3 === 2 ? null : customers[n % customers.length], customerName: n % 3 === 2 ? "Khách lẻ" : "", phone: n % 3 === 2 ? `09020000${String(n).padStart(2, "0")}` : null,
      roomTypeId: types[type], roomId, stayType, checkInAt: new Date(now - hours * HOUR), checkOutAt: new Date(now + HOUR),
      adults: type === "family" ? 4 : 2, children: n % 4 === 1 ? 1 : 0, channel: channels[n % channels.length],
    }), uid);
    await checkInBooking(tx, b.id, roomId, uid);
    const [productId, quantity] = extras[n % extras.length];
    await addStayItem(tx, b.id, { productId, unitId: null, quantity }, uid);
    await checkOutBooking(tx, b.id, { paymentMethod: payments[n % payments.length], discount: 0, amountPaid: null, cashReceived: null, reference: null, branchId: null }, uid);
    await setRoomClean(tx, roomId, true, uid);
  }

  // 2 tuần lịch sử: mỗi ngày 1–4 lượt trả phòng.
  const perDay = [2, 1, 3, 2, 4, 3, 1, 2, 3, 2, 4, 3, 2];
  let n = 0;
  for (let day = 13; day >= 1; day--) {
    await inPast(day, async (tx) => {
      for (let i = 0; i < perDay[13 - day]; i++, n++) await stay(tx, n, n % 5 === 4 ? 2 : 1, n % 7 === 3 ? "HOUR" : n % 7 === 5 ? "SESSION" : "NIGHT");
    });
  }

  // Chi phí vận hành trong tháng.
  await inPast(12, (tx) => createExpense(tx, { title: "Tiền điện nước tháng trước", amount: 4_850_000, category: "Điện nước", note: null, status: "ACTIVE" }, uid));
  await inPast(10, (tx) => createExpense(tx, { title: "Mua đồ amenities (dầu gội, bàn chải, khăn)", amount: 2_300_000, category: "Vật tư phòng", note: null, status: "ACTIVE" }, uid));
  await inPast(5, (tx) => createExpense(tx, { title: "Giặt ga gối, khăn tắm", amount: 1_650_000, category: "Giặt là", note: null, status: "ACTIVE" }, uid));
  await inPast(2, (tx) => createExpense(tx, { title: "Sửa điều hòa Phòng 302", amount: 850_000, category: "Sửa chữa", note: null, status: "ACTIVE" }, uid));

  // Hôm nay: 2 lượt vừa trả phòng (phòng chưa dọn), 4 phòng đang ở, khách sắp đến, một đặt phòng đã hủy.
  await run(async (tx) => {
    await stay(tx, n++, 1);
    await stay(tx, n++, 1, "HOUR");
  });
  await run(async (tx) => {
    for (const roomId of [rooms.double[1], rooms.vip[3]]) await setRoomClean(tx, roomId, false, uid);
  });
  const now = Date.now();
  await run(async (tx) => {
    const staying = async (input: Booking, roomId: string, items: Array<[string, number]>) => {
      const b = await saveBooking(tx, { ...input, roomId }, uid);
      await checkInBooking(tx, b.id, roomId, uid);
      for (const [productId, quantity] of items) await addStayItem(tx, b.id, { productId, unitId: null, quantity }, uid);
    };
    await staying(booking({ customerId: customers[0], roomTypeId: types.double, checkInAt: new Date(now - 4 * HOUR), checkOutAt: vn(1, 12), channel: "Facebook / Zalo", deposit: { amount: 300000, fund: "CASH" } }), rooms.double[0], [[goods.water, 2], [goods.beerHn, 3]]);
    await staying(booking({ customerId: customers[3], roomTypeId: types.family, checkInAt: new Date(now - 26 * HOUR), checkOutAt: vn(2, 12), adults: 4, children: 2, channel: "OTA", note: "Khách đi Fansipan, gọi taxi 6h sáng" }), rooms.family[0], [[svc.motorbike, 2], [goods.noodle, 4]]);
    await staying(booking({ customerId: customers[4], roomTypeId: types.bungalow, checkInAt: new Date(now - 2 * HOUR), checkOutAt: vn(3, 12), channel: "Website", deposit: { amount: 1000000, fund: "BANK" } }), rooms.bungalow[0], [[svc.massage, 2]]);
    await staying(booking({ customerName: "Khách lẻ", phone: "0902000099", roomTypeId: types.vip, stayType: "HOUR", checkInAt: new Date(now - HOUR), checkOutAt: new Date(now + 2 * HOUR) }), rooms.vip[0], []);
  });
  await run(async (tx) => {
    const friday = (5 - new Date(vn(0, 12).getTime() + 7 * HOUR).getUTCDay() + 7) % 7 || 7;
    await saveBooking(tx, booking({ customerId: customers[2], roomTypeId: types.vip, roomId: rooms.vip[1], checkInAt: vn(1, 14), checkOutAt: vn(3, 12), channel: "Website", deposit: { amount: 1000000, fund: "BANK" } }), uid);
    await saveBooking(tx, booking({ customerName: "Đoàn Văn Khánh", phone: "0901000010", roomTypeId: types.double, checkInAt: vn(1, 14), checkOutAt: vn(2, 12), adults: 1, channel: "Điện thoại" }), uid);
    await saveBooking(tx, booking({ customerId: customers[5], roomTypeId: types.family, roomId: rooms.family[1], checkInAt: vn(2, 14), checkOutAt: vn(4, 12), adults: 5, children: 1, channel: "OTA" }), uid);
    await saveBooking(tx, booking({ customerId: customers[6], roomTypeId: types.bungalow, roomId: rooms.bungalow[1], checkInAt: vn(friday, 14), checkOutAt: vn(friday + 2, 12), children: 1, channel: "Facebook / Zalo", deposit: { amount: 500000, fund: "CASH" } }), uid);
    const cancelled = await saveBooking(tx, booking({ customerId: customers[7], roomTypeId: types.double, checkInAt: vn(4, 14), checkOutAt: vn(5, 12), channel: "Điện thoại" }), uid);
    await closeBooking(tx, cancelled.id, "CANCELLED", "Khách đổi lịch trình", null, uid);
  });

  await seedAssets(uid);
  console.log(`Đã nạp dữ liệu mẫu Homestay (có tài sản và sửa chữa): 4 hạng, 16 phòng, 20 hàng hóa/dịch vụ, 2 nhà cung cấp, 8 khách, ${n} lượt đã trả phòng, 4 đang ở, 4 sắp đến, 1 đã hủy.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
