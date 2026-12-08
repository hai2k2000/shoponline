import { bankName, hasBankInfo, vietQrImageUrl, type BankInfo } from "@/lib/store-settings";

/** VietQR transfer code with amount and order code pre-filled. Renders nothing when no bank account is set up. */
export function VietQrBox({ bank, amount, orderCode }: { bank: BankInfo | null; amount: number; orderCode: string }) {
  if (!bank || !hasBankInfo(bank) || amount <= 0) return null;
  const src = vietQrImageUrl(bank, { amount, addInfo: orderCode, template: "compact2" });
  if (!src) return null;
  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-start">
      {/* eslint-disable-next-line @next/next/no-img-element -- external VietQR image */}
      <img src={src} alt={`Mã VietQR thanh toán ${orderCode}`} width={180} height={213} className="w-44 shrink-0 rounded bg-white" />
      <div className="grid gap-1 text-sm">
        <strong className="text-slate-900">Quét mã để chuyển khoản</strong>
        <span className="text-slate-600">Ngân hàng: {bankName(bank.bankBin)}</span>
        <span className="text-slate-600">Số tài khoản: <span className="font-mono">{bank.bankAccountNumber}</span></span>
        {bank.bankAccountName ? <span className="text-slate-600">Chủ tài khoản: {bank.bankAccountName}</span> : null}
        <span className="text-slate-600">Số tiền: {new Intl.NumberFormat("vi-VN").format(Math.round(amount))} đ</span>
        <span className="text-slate-600">Nội dung: <span className="font-mono">{orderCode}</span></span>
      </div>
    </div>
  );
}
