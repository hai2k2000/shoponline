"use client";

import { useMemo, useState } from "react";
import { Button, inputClass, ModalShell } from "@/components/admin/ui";

/** Lý do hủy/trả món gợi ý (đồng bộ với CANCEL_REASONS ở table-service). */
export const CANCEL_REASON_PRESETS = ["Khách đổi món", "Khách chờ lâu", "Nhập nhầm món", "Hết món", "Món bị lỗi"];

/** Hỏi số lượng và lý do khi hủy món đã báo bếp (thu ngân) hoặc trả món (bếp). */
export function CancelReasonModal({ title, productName, max, initialQuantity, confirmText, withSoldOut, onClose, onConfirm }: {
  title: string;
  productName: string;
  max: number;
  initialQuantity?: number;
  confirmText: string;
  withSoldOut?: boolean;
  onClose: () => void;
  onConfirm: (input: { quantity: number; reason: string; markSoldOut: boolean }) => void;
}) {
  const [quantity, setQuantity] = useState(Math.min(max, Math.max(1, initialQuantity || max)));
  const [reason, setReason] = useState("");
  const [markSoldOut, setMarkSoldOut] = useState(false);
  const ok = reason.trim().length > 0 && quantity >= 1 && quantity <= max;
  return (
    <ModalShell title={title} onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button tone="red" disabled={!ok} onClick={() => onConfirm({ quantity, reason: reason.trim(), markSoldOut })}>{confirmText}</Button></>}>
      <div className="grid gap-4 text-sm">
        <p className="font-semibold">{productName}</p>
        {max > 1 ? (
          <label className="grid gap-1"><span className="font-semibold">Số lượng</span>
            <input type="number" aria-label="Số lượng hủy" className={`${inputClass} w-28`} min={1} max={max} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(max, Math.floor(Number(event.target.value) || 1))))} />
          </label>
        ) : null}
        <div className="grid gap-2">
          <span className="font-semibold">Lý do</span>
          <div className="flex flex-wrap gap-2">
            {CANCEL_REASON_PRESETS.map((preset) => (
              <button key={preset} type="button" aria-pressed={reason === preset} onClick={() => { setReason(preset); if (preset === "Hết món" && withSoldOut) setMarkSoldOut(true); }} className={`rounded-full border px-3 py-1.5 font-semibold ${reason === preset ? "border-red-600 bg-red-600 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`}>{preset}</button>
            ))}
          </div>
          <input aria-label="Lý do hủy" className={`${inputClass} w-full`} value={reason} maxLength={200} placeholder="Hoặc nhập lý do khác" onChange={(event) => setReason(event.target.value)} />
        </div>
        {withSoldOut ? (
          <label className="flex items-center gap-2"><input type="checkbox" checked={markSoldOut} onChange={(event) => setMarkSoldOut(event.target.checked)} />Báo hết món này (không gọi thêm được cho đến khi bật lại)</label>
        ) : null}
      </div>
    </ModalShell>
  );
}

export type SoldOutProduct = { id: string; name: string; category: string | null; soldOut: boolean };

/** Bảng báo hết món tạm thời: tìm món, bật/tắt "Hết món". */
export function SoldOutModal({ products, endpoint, onClose, onChanged }: { products: SoldOutProduct[]; endpoint: string; onClose: () => void; onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const [onlySoldOut, setOnlySoldOut] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState(() => new Map(products.map((product) => [product.id, product.soldOut])));
  const list = useMemo(() => {
    const text = query.trim().toLowerCase();
    return products.filter((product) => (!onlySoldOut || state.get(product.id)) && (!text || product.name.toLowerCase().includes(text))).slice(0, 200);
  }, [products, query, onlySoldOut, state]);
  const count = [...state.values()].filter(Boolean).length;

  async function toggle(product: SoldOutProduct) {
    const next = !state.get(product.id);
    setBusy(product.id);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "soldOut", productIds: [product.id], soldOut: next }) });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setError(data.error || "Không thể cập nhật món.");
      else {
        setState((current) => new Map(current).set(product.id, next));
        onChanged();
      }
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setBusy("");
    }
  }

  return (
    <ModalShell title={`Hết món tạm thời (${count})`} onClose={onClose} width="max-w-lg" footer={<Button variant="outline" onClick={onClose}>Đóng</Button>}>
      <div className="grid gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <input aria-label="Tìm món" className={`${inputClass} min-w-0 flex-1`} value={query} placeholder="Tìm món" onChange={(event) => setQuery(event.target.value)} />
          <label className="flex items-center gap-2 whitespace-nowrap"><input type="checkbox" checked={onlySoldOut} onChange={(event) => setOnlySoldOut(event.target.checked)} />Chỉ món đang hết</label>
        </div>
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
        <ul className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {list.map((product) => {
            const soldOut = Boolean(state.get(product.id));
            return (
              <li key={product.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{product.name}</p>
                  {product.category ? <p className="text-xs text-slate-500">{product.category}</p> : null}
                </div>
                <button type="button" role="switch" aria-checked={soldOut} aria-label={`Hết món ${product.name}`} disabled={busy === product.id} onClick={() => toggle(product)} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${soldOut ? "bg-red-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                  {soldOut ? "Đang hết" : "Còn món"}
                </button>
              </li>
            );
          })}
          {!list.length ? <li className="px-3 py-8 text-center text-slate-500">Không có món phù hợp.</li> : null}
        </ul>
      </div>
    </ModalShell>
  );
}
