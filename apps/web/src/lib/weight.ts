/** Hàng bán theo cân: số lượng lưu bằng gram, giá lưu theo gram, giao diện dùng kg. */

/** EAN-13 check digit of the first 12 digits. */
function ean13Check(digits: string) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

/**
 * Tem cân EAN-13: 2 số đầu "2x" + mã PLU 5 số + khối lượng gram 5 số + số kiểm tra. Ví dụ 20 00123 00350 c = PLU 00123, 350 g.
 * shortcut: chỉ một kiểu tem cố định; khi gặp cân in kiểu khác (có cờ, in giá thay vì khối lượng) thì thêm cấu hình định dạng.
 */
export function parseScaleBarcode(code: string) {
  if (!/^2\d{12}$/.test(code)) return null;
  if (ean13Check(code) !== Number(code[12])) return null;
  const grams = Number(code.slice(7, 12));
  if (grams <= 0) return null;
  return { scaleCode: code.slice(2, 7), grams };
}

/** 350 → "0,35 kg"; 1250 → "1,25 kg". */
export function formatGrams(grams: number) {
  return `${(grams / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 3 })} kg`;
}

/** "0,35" hoặc "0.35" (kg) → 350 gram; không hợp lệ → null. */
export function kgTextToGrams(text: string) {
  const value = Number(text.trim().replace(",", "."));
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 1000);
}

/** Giá theo kg trên giao diện ↔ giá theo gram trong DB. */
export const perKg = (pricePerGram: number) => Math.round(pricePerGram * 1000);
export const perGram = (pricePerKg: number) => pricePerKg / 1000;
