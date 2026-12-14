/* Homestay: tính tiền phòng dự kiến (dùng chung server và màn hình đặt phòng). */

export type StayType = "NIGHT" | "SESSION" | "HOUR";
export const STAY_TYPE_LABELS: Record<StayType, string> = { NIGHT: "Ngày đêm", SESSION: "Buổi", HOUR: "Giờ" };
const UNIT_LABELS: Record<StayType, string> = { NIGHT: "đêm", SESSION: "buổi", HOUR: "giờ" };

export type RoomPrices = {
  standardAdults: number; standardChildren: number;
  priceNight: number; priceSession: number; priceHour: number;
  extraAdultPrice: number; extraChildPrice: number;
};

const HOUR_MS = 3_600_000;
/** Ngày theo giờ Việt Nam, tính bằng số ngày kể từ 1970. */
const vnDay = (time: number) => Math.floor((time + 7 * HOUR_MS) / (24 * HOUR_MS));

/** Số đơn vị tính tiền: đêm = số lần qua ngày (giờ Việt Nam), giờ = làm tròn lên, buổi = 1. Tối thiểu 1. */
export function stayUnits(stayType: StayType, checkInAt: Date, checkOutAt: Date) {
  const start = checkInAt.getTime();
  const end = checkOutAt.getTime();
  if (stayType === "NIGHT") return Math.max(1, vnDay(end) - vnDay(start));
  if (stayType === "HOUR") return Math.max(1, Math.ceil((end - start) / HOUR_MS));
  return 1;
}

/** Tiền phòng dự kiến: giá cơ sở × số đơn vị + phụ thu người vượt sức chứa tiêu chuẩn (theo đêm, hoặc một lần với giờ/buổi). */
export function estimateStay(type: RoomPrices, stayType: StayType, checkInAt: Date, checkOutAt: Date, adults: number, children: number) {
  const units = stayUnits(stayType, checkInAt, checkOutAt);
  const unitPrice = stayType === "NIGHT" ? type.priceNight : stayType === "SESSION" ? type.priceSession : type.priceHour;
  const extraAdults = Math.max(0, adults - type.standardAdults);
  const extraChildren = Math.max(0, children - type.standardChildren);
  const extra = (extraAdults * type.extraAdultPrice + extraChildren * type.extraChildPrice) * (stayType === "NIGHT" ? units : 1);
  return { units, unitLabel: UNIT_LABELS[stayType], unitPrice, base: units * unitPrice, extra, total: units * unitPrice + extra };
}
