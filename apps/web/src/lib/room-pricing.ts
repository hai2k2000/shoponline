/* Homestay: tính tiền phòng dự kiến (dùng chung server và màn hình đặt phòng). */

export type StayType = "NIGHT" | "SESSION" | "HOUR";
export const STAY_TYPE_LABELS: Record<StayType, string> = { NIGHT: "Ngày đêm", SESSION: "Buổi", HOUR: "Giờ" };
const UNIT_LABELS: Record<StayType, string> = { NIGHT: "đêm", SESSION: "buổi", HOUR: "giờ" };

export type RoomPrices = {
  standardAdults: number; standardChildren: number;
  priceNight: number; priceSession: number; priceHour: number;
  extraAdultPrice: number; extraChildPrice: number;
  /** Phụ thu mỗi giờ trả phòng trễ (ngày đêm, buổi). */
  extraHourPrice?: number;
  /** Bảng giá linh hoạt của hạng phòng (cuối tuần, mùa, dịp lễ). */
  rates?: RoomRate[];
};

/** Giá theo bảng giá linh hoạt; null = dùng giá cơ sở. Ngày dạng YYYY-MM-DD giờ Việt Nam, gồm cả ngày cuối. */
export type RoomRate = { weekdays: number[]; from: string | null; to: string | null; priority: number; night: number | null; session: number | null; hour: number | null };
export const WEEKDAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Trả phòng trễ không quá chừng này thì chưa tính phụ thu quá giờ. */
export const LATE_GRACE_MIN = 15;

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

const RATE_FIELD = { NIGHT: "night", SESSION: "session", HOUR: "hour" } as const;
const isoDay = (day: number) => new Date(day * 24 * HOUR_MS).toISOString().slice(0, 10);

/** Giá một đơn vị của ngày (YYYY-MM-DD): bảng giá khớp thứ và khoảng ngày, ưu tiên cao nhất (bằng nhau thì bảng sau); không khớp = giá cơ sở. */
export function rateOn(type: RoomPrices, stayType: StayType, date: string) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const field = RATE_FIELD[stayType];
  let best: RoomRate | null = null;
  for (const rate of type.rates || []) {
    if (rate[field] == null) continue;
    if (rate.weekdays.length && !rate.weekdays.includes(weekday)) continue;
    if ((rate.from && date < rate.from) || (rate.to && date > rate.to)) continue;
    if (!best || rate.priority >= best.priority) best = rate;
  }
  return best ? (best[field] as number) : stayType === "NIGHT" ? type.priceNight : stayType === "SESSION" ? type.priceSession : type.priceHour;
}

/**
 * Tiền phòng dự kiến. Ngày đêm: mỗi đêm lấy giá của ngày bắt đầu đêm đó; buổi, giờ: lấy giá của ngày nhận phòng.
 * Phụ thu người vượt sức chứa tiêu chuẩn tính theo đêm, hoặc một lần với giờ / buổi.
 */
export function estimateStay(type: RoomPrices, stayType: StayType, checkInAt: Date, checkOutAt: Date, adults: number, children: number) {
  const units = stayUnits(stayType, checkInAt, checkOutAt);
  const firstDay = vnDay(checkInAt.getTime());
  const prices = stayType === "NIGHT" ? Array.from({ length: units }, (_, index) => rateOn(type, stayType, isoDay(firstDay + index))) : [rateOn(type, stayType, isoDay(firstDay))];
  const base = stayType === "NIGHT" ? prices.reduce((sum, price) => sum + price, 0) : units * prices[0];
  const unitLabel = UNIT_LABELS[stayType];
  const fmt = (value: number) => value.toLocaleString("vi-VN");
  const uniform = prices.every((price) => price === prices[0]);
  const priceText = uniform ? `${units} ${unitLabel} × ${fmt(prices[0])}` : `${units} ${unitLabel} (${prices.map(fmt).join(" + ")})`;
  const extraAdults = Math.max(0, adults - type.standardAdults);
  const extraChildren = Math.max(0, children - type.standardChildren);
  const extra = (extraAdults * type.extraAdultPrice + extraChildren * type.extraChildPrice) * (stayType === "NIGHT" ? units : 1);
  return { units, unitLabel, unitPrice: prices[0], prices, priceText, base, extra, total: base + extra };
}

/**
 * Tiền phòng lúc trả phòng. Ngày đêm, buổi: tính theo lịch đã đặt, trả trễ quá 15 phút thì phụ thu theo giờ (làm tròn lên).
 * Theo giờ: tính theo giờ thực ở (từ lúc nhận phòng đến lúc trả).
 */
export function checkoutCharge(type: RoomPrices, booking: { stayType: StayType; checkInAt: Date; checkOutAt: Date; checkedInAt: Date | null; adults: number; children: number }, checkedOutAt: Date) {
  const hourly = booking.stayType === "HOUR";
  const start = hourly ? booking.checkedInAt || booking.checkInAt : booking.checkInAt;
  const end = hourly ? checkedOutAt : booking.checkOutAt;
  const stay = estimateStay(type, booking.stayType, start, end, booking.adults, booking.children);
  const lateMs = checkedOutAt.getTime() - booking.checkOutAt.getTime();
  const lateHours = !hourly && lateMs > LATE_GRACE_MIN * 60_000 ? Math.ceil(lateMs / 3_600_000) : 0;
  const lateFee = lateHours * (type.extraHourPrice || 0);
  return { ...stay, lateHours, lateFee, total: stay.total + lateFee };
}
