"use client";

import { useEffect, useState } from "react";
import { ClipboardList, Search, X } from "lucide-react";

export type OpenCustomerOrder = {
  id: string;
  code: string;
  createdAt: string;
  expectedAt: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  priceBookId: string | null;
  discount: number;
  total: number;
  deposit: number;
  note: string | null;
  items: Array<{ productId: string; unitId: string | null; name: string; sku: string | null; unitName: string; quantity: number; conversion: number; price: number; reserved: number }>;
};

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value));
const fieldClass = "h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";
const dateText = (iso: string, withTime = true) => new Intl.DateTimeFormat("vi-VN", withTime ? { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" } : { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

function Shell({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <section className="grid max-h-[calc(100vh-2rem)] w-full max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl" role="dialog" aria-label={title}>
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-100" aria-label="Đóng"><X className="size-5" /></button>
        </header>
        <div className="overflow-y-auto p-5 text-sm">{children}</div>
        {footer ? <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</footer> : null}
      </section>
    </div>
  );
}

/** Lưu giỏ hàng thành đơn đặt: giữ hàng, thu cọc, hẹn ngày lấy. */
export function SaveOrderModal({ customerName, total, payload, onClose, onSaved }: { customerName: string | null; total: number; payload: Record<string, unknown>; onClose: () => void; onSaved: () => void }) {
  const [deposit, setDeposit] = useState(0);
  const [fund, setFund] = useState<"CASH" | "BANK">("CASH");
  const [expectedAt, setExpectedAt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ code: string; total: number; deposit: number; waiting: Array<{ name: string; missing: number }> } | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/customer-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create", ...payload, deposit, depositFund: fund, expectedAt: expectedAt || null, note: note.trim() || null }) });
      const data = (await response.json().catch(() => ({}))) as { code?: string; total?: number; deposit?: number; waiting?: Array<{ name: string; missing: number }>; error?: string };
      if (!response.ok || !data.code) return setError(data.error || "Không lưu được đơn đặt hàng.");
      setDone({ code: data.code, total: data.total || 0, deposit: data.deposit || 0, waiting: data.waiting || [] });
    } catch {
      setError("Mất kết nối, đơn đặt chưa được lưu.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Shell title="Đã lưu đơn đặt hàng" onClose={onSaved} footer={<button type="button" autoFocus onClick={onSaved} className="rounded-md bg-teal-700 px-4 py-2 font-semibold text-white">Đơn mới</button>}>
        <div className="grid gap-2 text-center">
          <p className="text-base font-semibold text-teal-800">{done.code} · {customerName}</p>
          <p>Giá trị đơn {money(done.total)}{done.deposit ? ` · Đã cọc ${money(done.deposit)}` : ""}</p>
          {done.waiting.length ? <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">Chờ hàng: {done.waiting.map((row) => `${row.name} (thiếu ${row.missing})`).join(", ")}</p> : <p className="text-slate-500">Hàng đã được giữ cho khách.</p>}
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      title="Lưu đơn đặt hàng"
      onClose={onClose}
      footer={<><button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50">Hủy</button><button type="button" onClick={() => void save()} disabled={busy || !customerName} className="flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 font-semibold text-white disabled:opacity-50"><ClipboardList className="size-4" />{busy ? "Đang lưu..." : "Lưu đơn đặt"}</button></>}
    >
      <div className="grid gap-3">
        <p>Khách: <strong>{customerName || "Chưa chọn"}</strong> · Giá trị đơn <strong>{money(total)}</strong></p>
        {!customerName ? <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">Chọn khách hàng (F4) trước khi đặt hàng.</p> : null}
        <div className="grid gap-3 md:grid-cols-3">
          <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Tiền cọc</span><input value={deposit || ""} onChange={(event) => setDeposit(Math.min(total, Number(event.target.value.replace(/\D/g, "")) || 0))} inputMode="numeric" placeholder="0" className={`${fieldClass} text-right`} aria-label="Tiền cọc" /></label>
          <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Hình thức cọc</span><select value={fund} onChange={(event) => setFund(event.target.value as "CASH" | "BANK")} className={fieldClass}><option value="CASH">Tiền mặt</option><option value="BANK">Chuyển khoản</option></select></label>
          <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Ngày hẹn lấy hàng</span><input type="date" value={expectedAt} onChange={(event) => setExpectedAt(event.target.value)} className={fieldClass} /></label>
        </div>
        <label className="grid gap-1"><span className="text-xs font-semibold text-slate-600">Ghi chú</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} className={fieldClass} placeholder="Ví dụ: khách lấy chiều thứ 7" /></label>
        <p className="text-xs text-slate-500">Hàng trong đơn được giữ lại (không bán cho khách khác). Khi khách đến lấy, mở Đơn đặt (F7) để lập hóa đơn, tiền cọc tự trừ vào hóa đơn.</p>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p> : null}
      </div>
    </Shell>
  );
}

/** Danh sách đơn đặt đang giữ hàng để lập hóa đơn. */
export function OpenOrdersModal({ onClose, onPick }: { onClose: () => void; onPick: (order: OpenCustomerOrder) => void }) {
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<OpenCustomerOrder[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/admin/customer-orders?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((data: { orders?: OpenCustomerOrder[] }) => setOrders(data.orders || []))
        .catch(() => undefined);
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  return (
    <Shell title="Đơn đặt hàng đang giữ" onClose={onClose}>
      <div className="grid gap-3">
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mã đơn đặt, tên hoặc SĐT khách" className={`${fieldClass} pl-9`} aria-label="Tìm đơn đặt" />
        </label>
        <table className="w-full">
          <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Mã đơn đặt</th><th className="py-2">Khách hàng</th><th className="py-2">Hàng</th><th className="py-2 text-right">Tổng</th><th className="py-2 text-right">Đã cọc</th><th /></tr></thead>
          <tbody>
            {(orders || []).map((order) => {
              const waiting = order.items.filter((item) => item.reserved < item.quantity * item.conversion).length;
              return (
                <tr key={order.id} className="border-b border-slate-100 align-top">
                  <td className="py-2"><strong>{order.code}</strong><span className="block text-xs text-slate-500">{dateText(order.createdAt)}{order.expectedAt ? ` · hẹn ${dateText(order.expectedAt, false)}` : ""}</span></td>
                  <td className="py-2">{order.customerName}{order.customerPhone ? <span className="block text-xs text-slate-500">{order.customerPhone}</span> : null}</td>
                  <td className="py-2 text-xs">{order.items.map((item) => `${item.name} ×${item.quantity}`).join(", ")}{waiting ? <span className="mt-1 block font-semibold text-amber-700">{waiting} dòng chờ hàng</span> : null}</td>
                  <td className="py-2 text-right">{money(order.total)}</td>
                  <td className="py-2 text-right">{order.deposit ? money(order.deposit) : "-"}</td>
                  <td className="py-2 pl-2 text-right"><button type="button" onClick={() => onPick(order)} className="whitespace-nowrap rounded-md border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50">Lập hóa đơn</button></td>
                </tr>
              );
            })}
            {orders && !orders.length ? <tr><td colSpan={6} className="py-6 text-center text-slate-500">Không có đơn đặt đang giữ hàng.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
