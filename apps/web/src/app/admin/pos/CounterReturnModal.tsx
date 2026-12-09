"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, RotateCcw, Search, X } from "lucide-react";

type OrderHit = { id: string; orderCode: string; createdAt: string; total: number; channel: string; customerName: string | null; customerPhone: string | null; lines: number };
type Line = { orderItemId: string; productId: string | null; productName: string; sku: string | null; unitName: string; sold: number; returned: number; remaining: number; unitRefund: number };
type ReturnableOrder = { id: string; orderCode: string; createdAt: string; customerId: string | null; customerName: string | null; total: number; daysLeft: number | null; returnDays: number | null; lines: Line[] };
type RefundMethod = "CASH" | "TRANSFER" | "CARD";

/** Thông tin đổi hàng chuyển sang giỏ thu ngân: hóa đơn mới được trừ `refund`. */
export type ExchangeDraft = {
  payload: { orderId: string; items: Array<{ orderItemId: string; quantity: number }>; reason: string; fee: number; refundMethod: RefundMethod; allowExpired: boolean; note: string | null };
  orderCode: string;
  customerId: string | null;
  refund: number;
  /** Số lượng (đơn vị cơ bản) theo sản phẩm sẽ nhập lại kho. */
  restock: Record<string, number>;
};

const REASONS = ["Khách đổi ý", "Không vừa size", "Không hợp màu", "Hàng lỗi", "Khác"];
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value));
const fieldClass = "h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const dateText = (iso: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

export function CounterReturnModal({ canOverride, onClose, onExchange, onReturned }: { canOverride: boolean; onClose: () => void; onExchange: (draft: ExchangeDraft) => void; onReturned: (restock: Record<string, number>) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<OrderHit[]>([]);
  const [order, setOrder] = useState<ReturnableOrder | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState(REASONS[0]);
  const [fee, setFee] = useState(0);
  const [refundMethod, setRefundMethod] = useState<RefundMethod>("CASH");
  const [allowExpired, setAllowExpired] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ code: string; refund: number; fee: number; orderCode: string } | null>(null);

  useEffect(() => {
    if (order) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/admin/pos/returns?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((data: { orders?: OrderHit[] }) => setHits(data.orders || []))
        .catch(() => undefined);
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, order]);

  async function openOrder(id: string) {
    setError("");
    const response = await fetch(`/api/admin/pos/returns?orderId=${encodeURIComponent(id)}`);
    const data = (await response.json().catch(() => ({}))) as { order?: ReturnableOrder; error?: string };
    if (!response.ok || !data.order) return setError(data.error || "Không mở được hóa đơn.");
    setOrder(data.order);
    setQty({});
    setFee(0);
    setAllowExpired(false);
  }

  const picked = useMemo(() => (order ? order.lines.filter((line) => (qty[line.orderItemId] || 0) > 0).map((line) => ({ line, quantity: qty[line.orderItemId], total: Math.round(line.unitRefund * qty[line.orderItemId]) })) : []), [order, qty]);
  const goods = picked.reduce((sum, row) => sum + row.total, 0);
  const feeValue = Math.min(fee, goods);
  const refund = goods - feeValue;
  const expired = order?.daysLeft != null && order.daysLeft < 0;
  const blocked = !picked.length || (expired && (!allowExpired || !canOverride));

  function payload() {
    return { orderId: order!.id, items: picked.map((row) => ({ orderItemId: row.line.orderItemId, quantity: row.quantity })), reason, fee: feeValue, refundMethod, allowExpired, note: null };
  }
  function restock() {
    const map: Record<string, number> = {};
    for (const row of picked) if (row.line.productId) map[row.line.productId] = (map[row.line.productId] || 0) + row.quantity;
    return map;
  }

  async function submitReturn() {
    if (blocked || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/pos/returns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload()) });
      const data = (await response.json().catch(() => ({}))) as { result?: { code: string; refund: number; fee: number }; error?: string };
      if (!response.ok || !data.result) return setError(data.error || "Không thể trả hàng.");
      onReturned(restock());
      setDone({ code: data.result.code, refund: data.result.refund, fee: data.result.fee, orderCode: order!.orderCode });
    } catch {
      setError("Mất kết nối, chưa trả hàng. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  function startExchange() {
    if (blocked) return;
    onExchange({ payload: payload(), orderCode: order!.orderCode, customerId: order!.customerId, refund, restock: restock() });
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <section className="grid max-h-[calc(100vh-2rem)] w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl" role="dialog" aria-label="Đổi trả hàng">
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <h2 className="text-lg font-semibold">{done ? "Đã trả hàng" : order ? `Trả hàng · ${order.orderCode}` : "Chọn hóa đơn đổi trả"}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-100" aria-label="Đóng"><X className="size-5" /></button>
        </header>

        <div className="overflow-y-auto p-5 text-sm">
          {done ? (
            <div className="grid gap-2 text-center">
              <p className="text-base font-semibold text-teal-800">Phiếu trả {done.code} (HĐ {done.orderCode})</p>
              {done.fee ? <p>Phí trả hàng: {money(done.fee)}</p> : null}
              <p className="text-2xl font-bold">Trả khách {money(done.refund)}</p>
              <p className="text-slate-500">Hàng đã nhập lại kho. Xem lại ở Đơn hàng &gt; Trả hàng.</p>
            </div>
          ) : !order ? (
            <div className="grid gap-3">
              <label className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mã hóa đơn, tên hoặc SĐT khách" className={`${fieldClass} pl-9`} aria-label="Tìm hóa đơn" />
              </label>
              <table className="w-full">
                <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Mã hóa đơn</th><th className="py-2">Thời gian</th><th className="py-2">Khách hàng</th><th className="py-2 text-right">Tổng</th><th /></tr></thead>
                <tbody>
                  {hits.map((hit) => (
                    <tr key={hit.id} className="border-b border-slate-100">
                      <td className="py-2 font-semibold">{hit.orderCode}</td>
                      <td className="py-2 text-slate-600">{dateText(hit.createdAt)}</td>
                      <td className="py-2">{hit.customerName || "Khách lẻ"}{hit.customerPhone ? <span className="block text-xs text-slate-500">{hit.customerPhone}</span> : null}</td>
                      <td className="py-2 text-right">{money(hit.total)}</td>
                      <td className="py-2 text-right"><button type="button" onClick={() => void openOrder(hit.id)} className="rounded-md border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50">Chọn</button></td>
                    </tr>
                  ))}
                  {!hits.length ? <tr><td colSpan={5} className="py-6 text-center text-slate-500">Không có hóa đơn phù hợp.</td></tr> : null}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid gap-3">
              <p className="text-slate-600">{dateText(order.createdAt)} · {order.customerName || "Khách lẻ"} · Tổng {money(order.total)}{order.returnDays != null ? ` · Hạn đổi trả ${order.returnDays} ngày` : ""}</p>
              {expired ? (
                <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                  Hóa đơn đã quá hạn đổi trả {-order.daysLeft!} ngày.
                  {canOverride ? <label className="ml-2 inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={allowExpired} onChange={(event) => setAllowExpired(event.target.checked)} />Vẫn cho trả (quản lý)</label> : " Cần quản lý duyệt."}
                </div>
              ) : null}
              <table className="w-full">
                <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Hàng hóa</th><th className="py-2 text-right">Đã mua</th><th className="py-2 text-right">Đã trả</th><th className="py-2 text-right">Giá trả</th><th className="w-28 py-2 text-right">SL trả</th></tr></thead>
                <tbody>
                  {order.lines.map((line) => (
                    <tr key={line.orderItemId} className="border-b border-slate-100">
                      <td className="py-2 pr-2"><span className="font-semibold">{line.productName}</span><span className="block text-xs text-slate-500">{line.sku}{line.unitName ? ` · ${line.unitName}` : ""}</span></td>
                      <td className="py-2 text-right">{line.sold}</td>
                      <td className="py-2 text-right">{line.returned || ""}</td>
                      <td className="py-2 text-right">{money(line.unitRefund)}</td>
                      <td className="py-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <input aria-label={`Số lượng trả ${line.productName}`} type="number" min={0} max={line.remaining} disabled={!line.remaining} value={qty[line.orderItemId] || ""} onChange={(event) => setQty((current) => ({ ...current, [line.orderItemId]: Math.max(0, Math.min(line.remaining, Math.trunc(Number(event.target.value) || 0))) }))} placeholder="0" className="h-8 w-16 rounded border border-slate-200 px-2 text-right" />
                          <span className="w-8 text-left text-xs text-slate-500">/{line.remaining}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Lý do</span><select value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass}>{REASONS.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Phí trả hàng</span><input value={fee || ""} onChange={(event) => setFee(Number(event.target.value.replace(/\D/g, "")) || 0)} inputMode="numeric" placeholder="0" className={`${fieldClass} text-right`} /></label>
                <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Trả tiền khách bằng</span><select value={refundMethod} onChange={(event) => setRefundMethod(event.target.value as RefundMethod)} className={fieldClass}><option value="CASH">Tiền mặt</option><option value="TRANSFER">Chuyển khoản</option><option value="CARD">Thẻ</option></select></label>
              </div>
              <div className="grid gap-1 rounded-md bg-slate-50 p-3">
                <div className="flex justify-between"><span>Tiền hàng trả ({picked.reduce((sum, row) => sum + row.quantity, 0)})</span><span>{money(goods)}</span></div>
                {feeValue ? <div className="flex justify-between"><span>Phí trả hàng</span><span>-{money(feeValue)}</span></div> : null}
                <div className="flex justify-between text-base font-semibold"><span>Cần trả khách</span><span>{money(refund)}</span></div>
              </div>
            </div>
          )}
          {error ? <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p> : null}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
          {done ? (
            <button type="button" onClick={onClose} className="rounded-md bg-teal-700 px-4 py-2 font-semibold text-white">Xong</button>
          ) : order ? (
            <>
              <button type="button" onClick={() => { setOrder(null); setError(""); }} className="mr-auto rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Chọn hóa đơn khác</button>
              <button type="button" onClick={startExchange} disabled={blocked} className="flex items-center gap-2 rounded-md border border-teal-600 px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50 disabled:opacity-50"><ArrowLeftRight className="size-4" />Đổi hàng: chọn hàng mới</button>
              <button type="button" onClick={() => void submitReturn()} disabled={blocked || busy} className="flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><RotateCcw className="size-4" />{busy ? "Đang trả..." : `Trả hàng · ${money(refund)}`}</button>
            </>
          ) : null}
        </footer>
      </section>
    </div>
  );
}
