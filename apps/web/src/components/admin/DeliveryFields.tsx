"use client";
import { Field, inputClass } from "@/components/admin/ui";

export type DeliveryFieldsValue = { partnerId: string | null; carrier: string; shippingFee: number; feePayer: "SHOP" | "CUSTOMER"; receiverName: string; receiverPhone: string; receiverAddress: string; weightGram?: number | null };
export type DeliveryPartnerOption = { id: string; name: string };
export function DeliveryFields({ value, onChange, partners }: { value: DeliveryFieldsValue; onChange: (value: DeliveryFieldsValue) => void; partners: DeliveryPartnerOption[] }) {
  const set = (patch: Partial<DeliveryFieldsValue>) => onChange({ ...value, ...patch });
  return <div className="grid gap-3 md:grid-cols-2">
    <Field label="Đối tác giao hàng"><select className={inputClass} value={value.partnerId || ""} onChange={e => set({ partnerId: e.target.value || null })}><option value="">Khác</option>{partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
    {!value.partnerId && <Field label="Tên đơn vị giao khác"><input required className={inputClass} value={value.carrier} onChange={e => set({ carrier: e.target.value })} /></Field>}
    <Field label="Phí ship"><input type="number" min={0} className={inputClass} value={value.shippingFee} onChange={e => set({ shippingFee: Number(e.target.value) })} /></Field>
    <Field label="Người trả phí"><select className={inputClass} value={value.feePayer} onChange={e => set({ feePayer: e.target.value as "SHOP" | "CUSTOMER" })}><option value="SHOP">Shop</option><option value="CUSTOMER">Khách hàng</option></select></Field>
    <Field label="Khối lượng (gram)"><input type="number" min={0} className={inputClass} value={value.weightGram ?? ""} onChange={e => set({ weightGram: e.target.value ? Number(e.target.value) : null })} placeholder="Tự tính từ hàng hóa" /></Field>
    <Field label="Người nhận"><input className={inputClass} value={value.receiverName} onChange={e => set({ receiverName: e.target.value })} /></Field>
    <Field label="Số điện thoại"><input className={inputClass} value={value.receiverPhone} onChange={e => set({ receiverPhone: e.target.value })} /></Field>
    <Field label="Địa chỉ nhận" wide><input className={inputClass} value={value.receiverAddress} onChange={e => set({ receiverAddress: e.target.value })} /></Field>
  </div>;
}
