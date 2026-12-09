"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Row = { id: string; code: string; name: string; kind: "AMOUNT" | "PERCENT"; value: number; autoApply: boolean; status: string; sortOrder: number };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const valueText = (row: Pick<Row, "kind" | "value">) => (row.kind === "PERCENT" ? `${row.value}% tiền hàng` : `${money(row.value)} đ`);

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/surcharges", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu khoản thu khác.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function SurchargesClient({ rows, canWrite }: { rows: Row[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [error, setError] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!status || row.status === status) && (!term || row.name.toLowerCase().includes(term) || row.code.toLowerCase().includes(term)));

  async function changeStatus(row: Row, next: "ACTIVE" | "HIDDEN" | "ARCHIVED") {
    if (next === "ARCHIVED" && !window.confirm(`Xóa khoản thu ${row.name}? Các hóa đơn đã thu vẫn giữ nguyên.`)) return;
    setError("");
    const message = await post({ action: "status", id: row.id, status: next });
    if (message) setError(message);
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thiết lập / Thu khác"
        title="Thu khác"
        description="Các khoản thu thêm trên hóa đơn như phí dịch vụ, phụ thu ngày lễ, phí đóng gói. Tính theo số tiền hoặc % tiền hàng sau giảm giá; khoản tự động được đưa sẵn vào hóa đơn, thu ngân vẫn bỏ chọn được."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Thu khác</Button> : null}
      />
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} khoản`}>
        <SearchField value={query} onChange={setQuery} placeholder="Mã hoặc tên khoản thu" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="ACTIVE">Đang áp dụng</option><option value="HIDDEN">Ngừng áp dụng</option><option value="">Tất cả</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã</th>
              <th className="px-4 py-3 font-semibold">Loại thu</th>
              <th className="px-4 py-3 font-semibold">Giá trị</th>
              <th className="px-4 py-3 font-semibold">Tự động đưa vào hóa đơn</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3 font-mono text-xs">{row.code}</td>
                <td className="px-4 py-3 font-semibold">{row.name}</td>
                <td className="px-4 py-3">{valueText(row)}</td>
                <td className="px-4 py-3">{row.autoApply ? <StatusBadge tone="blue">Tự động</StatusBadge> : <span className="text-slate-500">Thu ngân chọn</span>}</td>
                <td className="px-4 py-3">{row.status === "ACTIVE" ? <StatusBadge tone="emerald">Đang áp dụng</StatusBadge> : <StatusBadge tone="slate">Ngừng áp dụng</StatusBadge>}</td>
                <td className="px-4 py-3">
                  {canWrite ? (
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setEditing(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
                      <button type="button" onClick={() => void changeStatus(row, row.status === "ACTIVE" ? "HIDDEN" : "ACTIVE")} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50">{row.status === "ACTIVE" ? "Ngừng áp dụng" : "Áp dụng"}</button>
                      <button type="button" aria-label={`Xóa ${row.name}`} onClick={() => void changeStatus(row, "ARCHIVED")} className="grid size-9 place-items-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có khoản thu khác" description="Thêm phí dịch vụ hoặc phụ thu để thu ngân đưa vào hóa đơn." /> : null}
      </DataPanel>
      {editing ? <SurchargeModal row={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function SurchargeModal({ row, onClose, onSaved }: { row: Row | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(row?.code || "");
  const [name, setName] = useState(row?.name || "");
  const [kind, setKind] = useState<"AMOUNT" | "PERCENT">(row?.kind || "PERCENT");
  const [value, setValue] = useState(row ? String(row.value) : "");
  const [autoApply, setAutoApply] = useState(row?.autoApply ?? false);
  const [sortOrder, setSortOrder] = useState(String(row?.sortOrder ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (busy) return;
    const amount = Number(value.replace(",", "."));
    if (!name.trim()) return setError("Nhập tên khoản thu.");
    if (!Number.isFinite(amount) || amount <= 0) return setError("Giá trị thu phải lớn hơn 0.");
    if (kind === "PERCENT" && amount > 100) return setError("Tỷ lệ thu tối đa 100%.");
    setBusy(true);
    setError("");
    const message = await post({ action: "save", id: row?.id || null, code: code.trim() || null, name: name.trim(), kind, value: amount, autoApply, sortOrder: Math.max(0, Math.floor(Number(sortOrder) || 0)) });
    setBusy(false);
    if (message) setError(message);
    else onSaved();
  }

  return (
    <ModalShell title={row ? `Sửa thu khác ${row.code}` : "Thêm thu khác"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <Field label="Mã thu khác"><input className={inputClass} value={code} maxLength={20} placeholder="Tự động (THK001)" onChange={(event) => setCode(event.target.value)} /></Field>
        <Field label="Loại thu *"><input className={inputClass} value={name} maxLength={80} placeholder="Phí dịch vụ" onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Tính theo">
          <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as "AMOUNT" | "PERCENT")}><option value="PERCENT">% tiền hàng</option><option value="AMOUNT">Số tiền (VND)</option></select>
        </Field>
        <Field label={kind === "PERCENT" ? "Tỷ lệ (%) *" : "Số tiền *"}><input className={inputClass} inputMode="decimal" value={value} placeholder={kind === "PERCENT" ? "5" : "10000"} onChange={(event) => setValue(event.target.value)} /></Field>
        <Field label="Thứ tự"><input className={inputClass} inputMode="numeric" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 font-semibold"><input type="checkbox" checked={autoApply} onChange={(event) => setAutoApply(event.target.checked)} />Tự động đưa vào hóa đơn</label>
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700 sm:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
