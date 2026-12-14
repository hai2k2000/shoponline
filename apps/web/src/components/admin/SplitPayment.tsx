"use client";

/** Chia thanh toán nhiều hình thức (tiền mặt + chuyển khoản + thẻ): ô nhập dùng chung cho Lễ tân, POS, bàn. */
export const SPLIT_METHODS = [["CASH", "Tiền mặt"], ["TRANSFER", "Chuyển khoản"], ["CARD", "Thẻ"]] as const;
export type SplitMethod = (typeof SPLIT_METHODS)[number][0];
export type SplitParts = Record<SplitMethod, string>;
export const EMPTY_SPLIT: SplitParts = { CASH: "", TRANSFER: "", CARD: "" };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

/** Các phần có tiền, tổng và lỗi (cần ≥ 2 hình thức, không vượt số cần thu). */
export function splitSummary(parts: SplitParts, due: number) {
  const splits = SPLIT_METHODS.map(([method]) => ({ method, amount: Math.max(0, Math.round(Number(parts[method].replace(/\D/g, "")) || 0)) })).filter((part) => part.amount > 0);
  const sum = splits.reduce((total, part) => total + part.amount, 0);
  const error = splits.length < 2 ? "Nhập số tiền cho ít nhất 2 hình thức." : sum > due ? `Tổng ${money(sum)} vượt số cần thu ${money(due)}.` : "";
  return { splits, sum, error };
}

export function SplitPaymentFields({ parts, onChange, due, inputClass, shortLabel = "ghi nợ" }: { parts: SplitParts; onChange: (parts: SplitParts) => void; due: number; inputClass: string; shortLabel?: string }) {
  const { sum, error } = splitSummary(parts, due);
  return (
    <div className="grid gap-2">
      {SPLIT_METHODS.map(([method, label]) => (
        <label key={method} className="flex items-center justify-between gap-3">{label}<input inputMode="numeric" className={`${inputClass} w-40 text-right`} value={parts[method] ? money(Number(parts[method].replace(/\D/g, "")) || 0) : ""} placeholder="0" aria-label={`Số tiền ${label.toLowerCase()}`} onChange={(event) => onChange({ ...parts, [method]: event.target.value })} /></label>
      ))}
      <p className={error ? "text-red-700" : "text-slate-600"}>{error || `Đã nhập ${money(sum)}${sum < due ? ` · còn thiếu ${money(due - sum)} (${shortLabel})` : " · đủ"}`}</p>
    </div>
  );
}
