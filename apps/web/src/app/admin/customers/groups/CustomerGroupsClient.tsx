"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, textareaClass } from "@/components/admin/ui";

type GroupRow = { id: string; name: string; discountPercent: number; note: string | null; customers: number; totalSpent: number; points: number };

export function CustomerGroupsClient({ rows, canWrite }: { rows: GroupRow[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<GroupRow | "new" | null>(null);
  const [error, setError] = useState("");
  const filtered = rows.filter((row) => !query.trim() || row.name.toLowerCase().includes(query.trim().toLowerCase()));

  async function archive(row: GroupRow) {
    if (!confirm(`Lưu trữ nhóm "${row.name}"? ${row.customers} khách sẽ không còn thuộc nhóm này.`)) return;
    setError("");
    const response = await fetch("/api/admin/customer-groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive", id: row.id }) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) setError(data.error || "Không thể lưu trữ nhóm.");
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Quan hệ / Khách hàng / Nhóm"
        title="Nhóm khách hàng"
        description="Phân nhóm khách (VIP, đại lý, khách quen…) và đặt mức giảm giá mặc định cho nhóm khi bán tại quầy."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Tạo nhóm</Button> : null}
      />
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} nhóm`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên nhóm" />
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Tên nhóm</th>
              <th className="px-4 py-3 text-right font-semibold">Giảm giá</th>
              <th className="px-4 py-3 text-right font-semibold">Số khách</th>
              <th className="px-4 py-3 text-right font-semibold">Tổng chi tiêu</th>
              <th className="px-4 py-3 text-right font-semibold">Tổng điểm</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="px-4 py-3"><strong>{row.name}</strong><p className="text-xs text-slate-500">{row.note || ""}</p></td>
                <td className="px-4 py-3 text-right">{row.discountPercent ? `${row.discountPercent}%` : "-"}</td>
                <td className="px-4 py-3 text-right">{row.customers}</td>
                <td className="px-4 py-3 text-right">{new Intl.NumberFormat("vi-VN").format(row.totalSpent)}</td>
                <td className="px-4 py-3 text-right">{row.points}</td>
                <td className="px-4 py-3"><div className="flex justify-end gap-2">{canWrite ? <><Button variant="outline" onClick={() => setEditing(row)}>Sửa</Button><Button tone="red" onClick={() => archive(row)}>Lưu trữ</Button></> : null}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có nhóm khách hàng" description="Tạo nhóm để phân loại khách và áp dụng giảm giá theo nhóm." /> : null}
      </DataPanel>
      {editing ? <GroupModal row={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </AdminPage>
  );
}

function GroupModal({ row, onClose }: { row: GroupRow | null; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(row?.name || "");
  const [discount, setDiscount] = useState(String(row?.discountPercent ?? 0));
  const [note, setNote] = useState(row?.note || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/customer-groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", id: row?.id || null, name, discountPercent: Number(discount) || 0, note: note || null }) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) return setError(data.error || "Không thể lưu nhóm.");
    onClose();
    router.refresh();
  }

  return (
    <ModalShell title={row ? `Sửa nhóm ${row.name}` : "Tạo nhóm khách hàng"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button disabled={busy || !name.trim()} onClick={save}>Lưu nhóm</Button></>}>
      <div className="grid gap-3">
        <Field label="Tên nhóm"><input className={inputClass} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} autoFocus /></Field>
        <Field label="Giảm giá mặc định khi bán tại quầy (%)"><input className={inputClass} type="number" min={0} max={100} step="0.5" value={discount} onChange={(event) => setDiscount(event.target.value)} /></Field>
        <Field label="Ghi chú"><textarea className={textareaClass} rows={3} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p className="text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
