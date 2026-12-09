"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

type ShiftState = {
  id: string;
  openedAt: string;
  openingCash: number;
  expectedCash: number;
  summary: { orders: number; revenue: number; byMethod: Record<string, number>; cashIn: number; cashOut: number };
};

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const time = (iso: string) => new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));
const METHOD = { CASH: "Tiền mặt", TRANSFER: "Chuyển khoản", BANK_TRANSFER: "Chuyển khoản", CARD: "Thẻ", DEPOSIT: "Trừ tiền cọc" } as Record<string, string>;
const digits = (value: string) => Number(value.replace(/\D/g, "")) || 0;

/** Ca làm việc trên màn hình Thu ngân: mở ca với tiền đầu ca, kết ca đếm tiền thực tế. */
export function ShiftControl({ refreshKey }: { refreshKey: string }) {
  const [shift, setShift] = useState<ShiftState | null | undefined>(undefined);
  const [modal, setModal] = useState<"open" | "close" | null>(null);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closed, setClosed] = useState<{ expectedCash: number; countedCash: number; difference: number } | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/shifts", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { shift: null }))
      .then((data: { shift: ShiftState | null }) => { if (alive) setShift(data.shift); })
      .catch(() => { if (alive) setShift(null); });
    return () => { alive = false; };
  }, [refreshKey, reload]);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const body = modal === "open" ? { action: "open", openingCash: amount, note: note.trim() || null } : { action: "close", id: shift!.id, countedCash: amount, note: note.trim() || null };
      const response = await fetch("/api/admin/shifts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await response.json().catch(() => ({}))) as { error?: string; expectedCash?: number; countedCash?: number; difference?: number };
      if (!response.ok) return setError(data.error || "Không thể cập nhật ca.");
      if (modal === "close") setClosed({ expectedCash: data.expectedCash!, countedCash: data.countedCash!, difference: data.difference! });
      else setModal(null);
      setReload((value) => value + 1);
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  function show(kind: "open" | "close") {
    setModal(kind);
    setAmount(kind === "close" && shift ? shift.expectedCash : 0);
    setNote("");
    setError("");
    setClosed(null);
  }

  if (shift === undefined) return null;
  const diff = shift ? amount - shift.expectedCash : 0;

  return (
    <>
      {shift ? (
        <button type="button" onClick={() => show("close")} className="flex h-10 items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-3 text-xs font-semibold text-teal-800 hover:bg-teal-100" title="Xem và kết ca">
          <Clock className="size-4" />Ca từ {time(shift.openedAt)} · Kết ca
        </button>
      ) : (
        <button type="button" onClick={() => show("open")} className="flex h-10 items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100">
          <Clock className="size-4" />Chưa mở ca · Mở ca
        </button>
      )}

      {modal ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
          <section role="dialog" aria-label={modal === "open" ? "Mở ca" : "Kết ca"} className="grid w-full max-w-md gap-3 rounded-lg border border-slate-200 bg-white p-5 text-sm shadow-xl">
            <h2 className="text-base font-semibold">{modal === "open" ? "Mở ca làm việc" : "Kết ca"}</h2>
            {modal === "close" && shift ? (
              <div className="grid gap-1 rounded-md bg-slate-50 p-3">
                <Line label="Bắt đầu" value={time(shift.openedAt)} />
                <Line label="Số đơn trong ca" value={String(shift.summary.orders)} />
                <Line label="Doanh thu trong ca" value={money(shift.summary.revenue)} />
                {Object.entries(shift.summary.byMethod).map(([method, value]) => <Line key={method} label={`Khách trả ${(METHOD[method] || method).toLowerCase()}`} value={money(value)} />)}
                <Line label="Tiền đầu ca" value={money(shift.openingCash)} />
                <Line label="Thu tiền mặt (bán hàng, phiếu thu)" value={`+${money(shift.summary.cashIn)}`} />
                <Line label="Chi tiền mặt (phiếu chi, hoàn tiền)" value={shift.summary.cashOut ? `-${money(shift.summary.cashOut)}` : "0"} />
                <Line label="Tiền mặt theo hệ thống" value={money(shift.expectedCash)} strong />
              </div>
            ) : (
              <p className="text-slate-600">Nhập số tiền mặt có trong két khi bắt đầu ca. Đơn bán tại quầy sẽ được ghi vào ca này.</p>
            )}
            {closed ? (
              <div className={`rounded-md p-3 font-semibold ${closed.difference === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                Đã kết ca. Thực tế {money(closed.countedCash)}, hệ thống {money(closed.expectedCash)}, chênh lệch {closed.difference > 0 ? "+" : ""}{money(closed.difference)}.
              </div>
            ) : (
              <>
                <label className="grid gap-1 font-semibold text-slate-700">{modal === "open" ? "Tiền đầu ca" : "Tiền mặt thực tế đếm được"}
                  <input autoFocus value={amount || ""} onChange={(event) => setAmount(digits(event.target.value))} inputMode="numeric" placeholder="0" className="h-10 rounded-md border border-slate-200 px-3 text-right font-normal" aria-label={modal === "open" ? "Tiền đầu ca" : "Tiền mặt thực tế"} />
                </label>
                {modal === "close" && shift ? <Line label="Chênh lệch" value={`${diff > 0 ? "+" : ""}${money(diff)}`} strong /> : null}
                <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="Ghi chú" className="h-10 rounded-md border border-slate-200 px-3" aria-label="Ghi chú ca" />
              </>
            )}
            {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModal(null)} className="h-10 rounded-md border border-slate-300 px-4 font-semibold hover:bg-slate-50">{closed ? "Đóng" : "Huỷ"}</button>
              {!closed ? <button type="button" onClick={() => void submit()} disabled={busy} className="h-10 rounded-md bg-teal-700 px-4 font-semibold text-white disabled:opacity-50">{busy ? "Đang lưu..." : modal === "open" ? "Mở ca" : "Kết ca"}</button> : null}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-2 ${strong ? "font-semibold" : ""}`}><span>{label}</span><span>{value}</span></div>;
}
