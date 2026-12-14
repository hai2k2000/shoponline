/* Homestay: bộ chuyển đổi kênh OTA. MOCK = giả lập để thử quy trình; LIVE cần tài khoản đối tác (Connectivity Partner / API) của từng kênh. */
import { AdminFormError } from "@/lib/admin-form";

export const OTA_CHANNELS = { BOOKING: "Booking.com", AGODA: "Agoda", AIRBNB: "Airbnb", TRAVELOKA: "Traveloka" } as const;
export type OtaCode = keyof typeof OTA_CHANNELS;
export const OTA_CODES = Object.keys(OTA_CHANNELS) as OtaCode[];
export const OTA_PROVIDERS = [
  { id: "MOCK", label: "Giả lập (thử quy trình, không gửi đi đâu)" },
  { id: "LIVE", label: "Kết nối thật (cần tài khoản đối tác của kênh)" },
] as const;
export const OTA_SECRET_FIELDS = [
  { key: "username", label: "Tài khoản kết nối" },
  { key: "apiKey", label: "Khóa API / mật khẩu kết nối" },
] as const;

/** Phòng trống và giá một đêm của một loại phòng trên kênh. */
export type AriRow = { otaRoomCode: string; date: string; available: number; price: number };
/** Đặt phòng kênh gửi về. Ngày dạng YYYY-MM-DD (giờ nhận / trả theo giờ chuẩn của chỗ nghỉ). */
export type PulledReservation = {
  otaCode: string; status: "NEW" | "CANCELLED";
  guestName: string; phone: string; otaRoomCode: string;
  checkIn: string; checkOut: string; adults: number; children: number;
  /** Số tiền khách trả trên kênh (tham khảo, đã gồm hoa hồng của kênh). */
  amount: number; note: string;
};
export type MappedRoom = { id: string; otaRoomCode: string; createdAt: Date };

export interface OtaAdapter {
  test(): Promise<string>;
  pushAri(rows: AriRow[]): Promise<{ pushed: number }>;
  pullReservations(since: Date | null, maps: MappedRoom[]): Promise<PulledReservation[]>;
}

const vnDate = (offsetDays: number) => new Date(Date.now() + 7 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

/**
 * Giả lập: với loại phòng ghép đầu tiên, trả về 3 đặt phòng:
 * -1 đặt mới 2 đêm sau 30 ngày; -2 đặt mới 1 đêm sau 40 ngày, lần lấy sau thì khách hủy; -UNMAPPED mã phòng chưa ghép (để thử xử lý lỗi).
 */
function mock(code: OtaCode): OtaAdapter {
  return {
    async test() { return `Kết nối giả lập ${OTA_CHANNELS[code]} sẵn sàng.`; },
    async pushAri(rows) { return { pushed: rows.length }; },
    async pullReservations(since, maps) {
      const map = maps[0];
      if (!map) return [];
      const guest = { phone: "0900000099", adults: 2, children: 0 };
      const cancelledLater = since !== null && since > map.createdAt;
      return [
        { ...guest, otaCode: `MOCK-${code}-${map.id}-1`, status: "NEW", guestName: `Khách ${OTA_CHANNELS[code]} (giả lập)`, otaRoomCode: map.otaRoomCode, checkIn: vnDate(30), checkOut: vnDate(32), amount: 2400000, note: "Yêu cầu tầng cao" },
        { ...guest, otaCode: `MOCK-${code}-${map.id}-2`, status: cancelledLater ? "CANCELLED" : "NEW", guestName: `Khách ${OTA_CHANNELS[code]} hủy sau (giả lập)`, otaRoomCode: map.otaRoomCode, checkIn: vnDate(40), checkOut: vnDate(41), amount: 1100000, note: "" },
        { ...guest, otaCode: `MOCK-${code}-${map.id}-UNMAPPED`, status: "NEW", guestName: `Khách ${OTA_CHANNELS[code]} phòng chưa ghép (giả lập)`, otaRoomCode: `${map.otaRoomCode}-KHAC`, checkIn: vnDate(35), checkOut: vnDate(36), amount: 900000, note: "" },
      ];
    },
  };
}

function unavailable(code: OtaCode): OtaAdapter {
  const fail = async (): Promise<never> => {
    throw new AdminFormError("BUSINESS_RULE_ERROR", `Chưa có kết nối thật với ${OTA_CHANNELS[code]}: cần tài khoản đối tác kết nối (Connectivity Partner / API) của kênh. Trong lúc chờ, dùng chế độ Giả lập.`);
  };
  return { test: fail, pushAri: fail, pullReservations: fail };
}

export function otaAdapter(code: OtaCode, provider: string): OtaAdapter {
  return provider === "MOCK" ? mock(code) : unavailable(code);
}
