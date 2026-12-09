/** Thu khác: dùng chung cho máy chủ và màn hình thu ngân (không import server). */
export type SurchargeView = { id: string; code: string; name: string; kind: "AMOUNT" | "PERCENT"; value: number; autoApply: boolean };

/** Số tiền thu khác: số tiền cố định, hoặc % trên tiền hàng sau giảm giá (làm tròn đồng). */
export function surchargeAmount(surcharge: { kind: string; value: number }, base: number) {
  if (surcharge.kind === "PERCENT") return Math.max(0, Math.round((Math.max(0, base) * surcharge.value) / 100));
  return Math.max(0, Math.round(surcharge.value));
}
