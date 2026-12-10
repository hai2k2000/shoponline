"use client";
import { useEffect, useState } from "react";
import { promotionLabels } from "@/lib/promotion-schema";
import type { AppliedPromotion, PromotionKind } from "@/server/services/promotion-engine";

export type PromotionPreview = { itemDiscount: number; invoiceDiscount: number; orderPromotions: AppliedPromotion[]; gifts: { productId: string; quantity: number; note: string }[] };
type Available = { id: string; name: string; kind: PromotionKind; amount: number };
export function PromotionPicker({ payload, selected, voucherCode, onSelect, onVoucher, onPreview }: { payload: string; selected: string[]; voucherCode: string; onSelect: (ids: string[]) => void; onVoucher: (code: string) => void; onPreview: (preview: PromotionPreview | null, error: string) => void }) {
  const [available, setAvailable] = useState<Available[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const input = JSON.parse(payload);
      if (!input.items.length) { setAvailable([]); setError(""); onPreview(null, ""); return; }
      setLoading(true);
      try {
        const response = await fetch("/api/admin/pos/promotions", { method: "POST", headers: { "content-type": "application/json" }, body: payload, signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Không thể tính khuyến mại.");
        if (controller.signal.aborted) return;
        setAvailable(data.available); setError(data.selectionError || ""); onPreview(data.applied, data.selectionError || "");
      } catch (e) { if (!controller.signal.aborted) { const message = e instanceof Error ? e.message : "Không thể tính khuyến mại."; setError(message); onPreview(null, message); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [payload, onPreview]);
  const money = (value: number) => new Intl.NumberFormat("vi-VN").format(value);
  return <section className="space-y-2 rounded border border-teal-200 bg-teal-50/40 p-3" aria-label="Khuyến mại"><h3 className="font-semibold">Khuyến mại</h3><label className="block text-sm">Mã voucher<input className="mt-1 h-9 w-full rounded border px-2" value={voucherCode} maxLength={80} onChange={e => { onVoucher(e.target.value.toUpperCase()); if (e.target.value.trim()) onSelect(selected.filter(id => !available.some(p => p.id === id && p.kind === "INVOICE"))); }} placeholder="Nhập mã dùng một lần" /></label>{loading ? <p role="status">Đang tính khuyến mại…</p> : null}{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}{available.map(p => <label key={p.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={p.kind === "VOUCHER" ? !!voucherCode : selected.includes(p.id)} disabled={p.kind === "VOUCHER"} onChange={e => { const invoiceIds = available.filter(a => a.kind === "INVOICE" || a.kind === "VOUCHER").map(a => a.id); const next = p.kind === "INVOICE" ? selected.filter(id => !invoiceIds.includes(id)) : selected; if (p.kind === "INVOICE" && e.target.checked) onVoucher(""); onSelect(e.target.checked ? [...next, p.id] : next.filter(id => id !== p.id)); }} /><span>{p.name} — {money(p.amount)} đ <small className="block text-slate-500">{promotionLabels[p.kind]}</small></span></label>)}{!loading && !available.length ? <p className="text-xs text-slate-500">Chưa có chương trình phù hợp.</p> : null}{selected.some(id => !available.some(p => p.id === id)) ? <button type="button" className="text-sm underline" onClick={() => onSelect([])}>Bỏ lựa chọn không còn phù hợp</button> : null}</section>;
}
