"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, inputClass, ModalShell } from "@/components/admin/ui";
import { promotionKinds, promotionLabels, promotionSchema } from "@/lib/promotion-schema";
import type { z } from "zod";

type Option = { id: string; name: string };
export type PromotionOptions = { products: Option[]; categories: Option[]; brands: Option[]; branches: Option[]; customerGroups: Option[] };
export type EditablePromotion = Omit<z.infer<typeof promotionSchema>, "startsAt" | "endsAt"> & { startsAt: string | null; endsAt: string | null };
const dateInput = (date: string | null | undefined) => date ? new Date(new Date(date).getTime() + 7 * 3600000).toISOString().slice(0, 16) : "";
const timeInput = (minutes: number | null | undefined) => minutes == null ? "" : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function PromotionEditor({ row, options, onClose, onSaved }: { row?: EditablePromotion; options: PromotionOptions; onClose: () => void; onSaved: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState(row?.kind ?? "INVOICE");
  const [tiers, setTiers] = useState(row?.tiers ?? [{ minQuantity: 2, percent: 10 }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const f = new FormData(event.currentTarget);
    const number = (key: string) => f.get(key) ? Number(f.get(key)) : null;
    const time = (key: string) => { const value = String(f.get(key) || ""); return value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null; };
    const parsed = promotionSchema.safeParse({
      id: row?.id, code: f.get("code"), name: f.get("name"), kind, discountType: f.get("discountType"), discountValue: number("discountValue") ?? 0,
      minOrder: number("minOrder") ?? 0, maxDiscount: number("maxDiscount"), usageLimit: number("usageLimit"),
      startsAt: f.get("startsAt") ? `${f.get("startsAt")}:00+07:00` : null, endsAt: f.get("endsAt") ? `${f.get("endsAt")}:00+07:00` : null,
      productIds: f.getAll("productIds"), categoryIds: f.getAll("categoryIds"), brandIds: f.getAll("brandIds"), branchIds: f.getAll("branchIds"), customerGroupIds: f.getAll("customerGroupIds"),
      timeFrom: time("timeFrom"), timeTo: time("timeTo"), weekdays: f.getAll("weekdays").map(Number),
      buyQuantity: number("buyQuantity"), giftProductId: f.get("giftProductId") || null, giftQuantity: number("giftQuantity"), tiers: kind === "QUANTITY_TIER" ? tiers : null,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/promotions/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed.data) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      router.refresh(); onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể lưu."); } finally { setBusy(false); }
  }
  return <ModalShell title={row ? "Sửa khuyến mãi" : "Tạo mã khuyến mãi"} onClose={onClose} footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Hủy</Button><button className="rounded bg-teal-700 px-4 py-2 text-white disabled:opacity-50" type="submit" form="advanced-promotion" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button></>}>
    <form id="advanced-promotion" onSubmit={submit} className="grid gap-4 md:grid-cols-2">
      {error ? <p role="alert" className="text-red-700 md:col-span-2">{error}</p> : null}
      <Field label="Mã *"><input name="code" required defaultValue={row?.code} className={inputClass} /></Field>
      <Field label="Tên chương trình *"><input name="name" required defaultValue={row?.name} className={inputClass} /></Field>
      <Field label="Loại chương trình"><select className={inputClass} value={kind} onChange={e => setKind(e.target.value as typeof kind)}>{promotionKinds.map(k => <option key={k} value={k}>{promotionLabels[k]}</option>)}</select></Field>
      <Field label="Loại giảm"><select name="discountType" className={inputClass} defaultValue={row?.discountType ?? "FIXED"}><option value="FIXED">Số tiền / đơn vị hàng</option><option value="PERCENT">Phần trăm</option></select></Field>
      <Field label="Giá trị giảm"><input name="discountValue" type="number" min="0" defaultValue={row?.discountValue ?? 0} className={inputClass} /></Field>
      <Field label="Đơn tối thiểu"><input name="minOrder" type="number" min="0" defaultValue={row?.minOrder ?? 0} className={inputClass} /></Field>
      <Field label="Giảm tối đa (hóa đơn / voucher)"><input name="maxDiscount" type="number" min="0" defaultValue={row?.maxDiscount ?? ""} className={inputClass} /></Field>
      <Field label="Giới hạn lượt"><input name="usageLimit" type="number" min="1" defaultValue={row?.usageLimit ?? ""} className={inputClass} /></Field>
      <Field label="Bắt đầu (giờ Việt Nam)"><input name="startsAt" type="datetime-local" defaultValue={dateInput(row?.startsAt)} className={inputClass} /></Field>
      <Field label="Kết thúc (giờ Việt Nam)"><input name="endsAt" type="datetime-local" defaultValue={dateInput(row?.endsAt)} className={inputClass} /></Field>
      <Field label="Từ giờ"><input name="timeFrom" type="time" defaultValue={timeInput(row?.timeFrom)} className={inputClass} /></Field>
      <Field label="Đến giờ (có thể qua nửa đêm)"><input name="timeTo" type="time" defaultValue={timeInput(row?.timeTo)} className={inputClass} /></Field>
      <fieldset className="md:col-span-2"><legend className="text-sm font-semibold">Ngày áp dụng (bỏ trống = mọi ngày)</legend><div className="flex flex-wrap gap-3">{["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((day, i) => <label key={day}><input name="weekdays" type="checkbox" value={i} defaultChecked={row?.weekdays.includes(i)} /> {day}</label>)}</div></fieldset>
      <Scope label="Chi nhánh" name="branchIds" options={options.branches} selected={row?.branchIds} />
      <Scope label="Nhóm khách" name="customerGroupIds" options={options.customerGroups} selected={row?.customerGroupIds} />
      {!["INVOICE", "VOUCHER"].includes(kind) ? <><Scope label="Hàng hóa" name="productIds" options={options.products} selected={row?.productIds} /><Scope label="Nhóm hàng" name="categoryIds" options={options.categories} selected={row?.categoryIds} /><Scope label="Thương hiệu" name="brandIds" options={options.brands} selected={row?.brandIds} /></> : null}
      {kind === "BUY_X_GET_Y" ? <><Field label="Số lượng mua *"><input required name="buyQuantity" type="number" min="1" defaultValue={row?.buyQuantity ?? 1} className={inputClass} /></Field><Field label="Hàng tặng *"><select required name="giftProductId" defaultValue={row?.giftProductId ?? ""} className={inputClass}><option value="">Chọn hàng</option>{options.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label="Số lượng tặng *"><input required name="giftQuantity" type="number" min="1" defaultValue={row?.giftQuantity ?? 1} className={inputClass} /></Field></> : null}
      {kind === "QUANTITY_TIER" ? <fieldset className="space-y-2 md:col-span-2"><legend>Bậc số lượng (tăng dần)</legend>{tiers.map((tier, i) => <div className="flex gap-2" key={i}><input aria-label={`Số lượng bậc ${i + 1}`} type="number" min="1" className={inputClass} value={tier.minQuantity} onChange={e => setTiers(tiers.map((t, j) => j === i ? { ...t, minQuantity: Number(e.target.value) } : t))} /><input aria-label={`Phần trăm bậc ${i + 1}`} type="number" min="0.01" max="100" step="any" className={inputClass} value={tier.percent} onChange={e => setTiers(tiers.map((t, j) => j === i ? { ...t, percent: Number(e.target.value) } : t))} /><Button variant="outline" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>Bỏ</Button></div>)}<Button variant="outline" onClick={() => setTiers([...tiers, { minQuantity: (tiers.at(-1)?.minQuantity ?? 0) + 1, percent: 10 }])}>Thêm bậc</Button></fieldset> : null}
    </form>
  </ModalShell>;
}

function Scope({ label, name, options, selected = [] }: { label: string; name: string; options: Option[]; selected?: string[] }) {
  const [query, setQuery] = useState("");
  return <fieldset className="min-w-0"><legend className="text-sm font-semibold">{label} (bỏ trống = tất cả)</legend><input aria-label={`Tìm ${label}`} placeholder="Tìm kiếm" className={inputClass} value={query} onChange={e => setQuery(e.target.value)} /><div className="max-h-36 overflow-auto rounded border p-2">{options.map(o => <label key={o.id} className={o.name.toLowerCase().includes(query.toLowerCase()) ? "block text-sm" : "hidden"}><input name={name} value={o.id} type="checkbox" defaultChecked={selected.includes(o.id)} /> {o.name}</label>)}</div></fieldset>;
}
