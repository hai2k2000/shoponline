// Client-safe helpers for the "Thiết lập" (settings) hub: VietQR payment info and period lock dates.

export const VIETQR_BANKS = [
  { bin: "970436", name: "Vietcombank" },
  { bin: "970415", name: "VietinBank" },
  { bin: "970418", name: "BIDV" },
  { bin: "970405", name: "Agribank" },
  { bin: "970407", name: "Techcombank" },
  { bin: "970422", name: "MBBank" },
  { bin: "970416", name: "ACB" },
  { bin: "970432", name: "VPBank" },
  { bin: "970423", name: "TPBank" },
  { bin: "970403", name: "Sacombank" },
  { bin: "970437", name: "HDBank" },
  { bin: "970441", name: "VIB" },
  { bin: "970443", name: "SHB" },
  { bin: "970426", name: "MSB" },
  { bin: "970448", name: "OCB" },
  { bin: "970431", name: "Eximbank" },
  { bin: "970440", name: "SeABank" },
  { bin: "970449", name: "LPBank" },
  { bin: "970454", name: "VietCapitalBank" },
  { bin: "970429", name: "SCB" },
  { bin: "970409", name: "BacABank" },
  { bin: "970412", name: "PVcomBank" },
  { bin: "970428", name: "NamABank" },
  { bin: "970419", name: "NCB" },
  { bin: "970425", name: "ABBANK" },
  { bin: "970427", name: "VietABank" },
  { bin: "970430", name: "PGBank" },
  { bin: "970433", name: "VietBank" },
  { bin: "970438", name: "BaoVietBank" },
  { bin: "970452", name: "KienLongBank" },
  { bin: "970400", name: "SaigonBank" },
  { bin: "970424", name: "ShinhanBank" },
  { bin: "963388", name: "Timo" },
  { bin: "546034", name: "CAKE" },
] as const;

export function bankName(bin: string | null | undefined) {
  return VIETQR_BANKS.find((bank) => bank.bin === bin)?.name || bin || "";
}

export type BankInfo = { bankBin: string | null; bankAccountNumber: string | null; bankAccountName: string | null };

export function hasBankInfo(info: BankInfo | null | undefined): info is { bankBin: string; bankAccountNumber: string; bankAccountName: string | null } {
  return !!info?.bankBin && !!info.bankAccountNumber;
}

/** Image URL of a VietQR transfer code (img.vietqr.io Quick Link). Amount in VND, rounded. */
export function vietQrImageUrl(info: BankInfo, options: { amount?: number; addInfo?: string; template?: "compact2" | "compact" | "qr_only" } = {}) {
  if (!hasBankInfo(info)) return null;
  const params = new URLSearchParams();
  if (options.amount && options.amount > 0) params.set("amount", String(Math.round(options.amount)));
  if (options.addInfo) params.set("addInfo", options.addInfo.slice(0, 50));
  if (info.bankAccountName) params.set("accountName", info.bankAccountName);
  const query = params.toString();
  return `https://img.vietqr.io/image/${encodeURIComponent(info.bankBin)}-${encodeURIComponent(info.bankAccountNumber)}-${options.template || "compact2"}.png${query ? `?${query}` : ""}`;
}

// Store runs in Vietnam (UTC+7, no DST).
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-11-30" -> Date at 00:00 Vietnam time of that day. */
export function vnDateFromIso(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) - VN_OFFSET_MS);
}

/** Date stored as 00:00 Vietnam time -> "2026-11-30". */
export function isoFromVnDate(value: Date | string | null | undefined) {
  if (!value) return "";
  const local = new Date(new Date(value).getTime() + VN_OFFSET_MS);
  return local.toISOString().slice(0, 10);
}

/** Records created before this instant are locked: the whole lock day is included. */
export function periodLockBoundary(lockDate: Date) {
  return new Date(lockDate.getTime() + DAY_MS);
}

export function vnDateText(value: Date | string) {
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}

/** Today's date in Vietnam as "YYYY-MM-DD". */
export function vnTodayIso(now = new Date()) {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}
