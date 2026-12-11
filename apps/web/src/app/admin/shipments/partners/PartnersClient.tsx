"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdminPage, PageHeader, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, Pagination, SearchField, SelectField, textareaClass } from "@/components/admin/ui";

type Partner = { id: string; name: string; type: string; phone: string | null; status: string; note: string | null; configured: boolean };
const labels: Record<string, string> = { SELF: "Tự giao", GHN: "GHN", GHTK: "GHTK", VIETTEL_POST: "Viettel Post", OTHER: "Khác" };
export function PartnersClient({ rows, canWrite }: { rows: Partner[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Partner | "new" | null>(null); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  const filtered = rows.filter(r => (!status || r.status === status) && `${r.name} ${r.phone || ""}`.toLowerCase().includes(query.toLowerCase()));
  const count = Math.max(1, Math.ceil(filtered.length / 12)); const current = Math.min(page, count);
  async function save(body: unknown) {
    if (busy) return; setBusy(true); setError("");
    try { const res = await fetch("/api/admin/shipments/partners", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const data = await res.json(); if (!res.ok) throw Error(data.error); setEditing(null); setMessage("Đã lưu đối tác."); router.refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Không thể lưu."); } finally { setBusy(false); }
  }
  const row = editing && editing !== "new" ? editing : null;
  return <AdminPage><PageHeader eyebrow="Admin / Vận đơn" title="Đối tác giao hàng" description="Quản lý đối tác và cấu hình kết nối được mã hóa." action={canWrite ? <Button onClick={() => { setError(""); setEditing("new"); }}>Tạo đối tác</Button> : undefined} />
    {message && <p role="status">{message}</p>}{error && <p role="alert" className="text-red-700">{error}</p>}
    <FilterBar resultText={`${filtered.length} đối tác`}><SearchField value={query} onChange={v => { setQuery(v); setPage(1); }} placeholder="Tìm kiếm" /><SelectField label="Trạng thái" value={status} onChange={v => { setStatus(v); setPage(1); }}><option value="">Tất cả</option><option value="ACTIVE">Hoạt động</option><option value="ARCHIVED">Ngừng hoạt động</option></SelectField></FilterBar>
    <DataPanel><table className="w-full text-left text-sm"><thead><tr>{["Tên", "Loại", "Điện thoại", "Cấu hình API", "Trạng thái", "Thao tác"].map(s => <th key={s} className="p-3">{s}</th>)}</tr></thead><tbody>{filtered.slice((current - 1) * 12, current * 12).map(r => <tr key={r.id} className="border-t"><td className="p-3">{r.name}</td><td>{labels[r.type]}</td><td>{r.phone || "-"}</td><td>{r.configured ? "Đã cấu hình" : "Chưa cấu hình"}</td><td>{r.status === "ACTIVE" ? "Hoạt động" : "Ngừng hoạt động"}</td><td>{canWrite && <div className="flex gap-2"><Button variant="outline" onClick={() => { setError(""); setEditing(r); }}>Sửa</Button><Button variant="outline" disabled={busy} onClick={() => { if (confirm(`${r.status === "ACTIVE" ? "Ngừng" : "Kích hoạt"} đối tác ${r.name}?`)) void save({ id: r.id, name: r.name, type: r.type, phone: r.phone, note: r.note, status: r.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE" }); }}>{r.status === "ACTIVE" ? "Ngừng" : "Kích hoạt"}</Button></div>}</td></tr>)}</tbody></table>{!filtered.length && <EmptyState title="Chưa có đối tác" description="Tạo đối tác hoặc đổi bộ lọc." />}<Pagination page={current} pageCount={count} onPageChange={setPage} /></DataPanel>
    {editing && <ModalShell title={row ? "Sửa đối tác" : "Tạo đối tác"} onClose={() => setEditing(null)}><form className="grid gap-3" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const raw = String(f.get("config") || "").trim(); let config; try { if (raw) config = JSON.parse(raw); } catch { setError("Cấu hình phải là JSON hợp lệ."); return; } void save({ id: row?.id, name: f.get("name"), type: f.get("type"), phone: f.get("phone"), note: f.get("note"), status: row?.status || "ACTIVE", ...(config === undefined ? {} : { config }) }); }}>
      <Field label="Tên đối tác *"><input required name="name" className={inputClass} defaultValue={row?.name} /></Field><Field label="Loại"><select name="type" className={inputClass} defaultValue={row?.type || "SELF"}>{Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field><Field label="Điện thoại"><input name="phone" className={inputClass} defaultValue={row?.phone || ""} /></Field><Field label="Cấu hình API (JSON, để trống để giữ nguyên)"><textarea name="config" className={textareaClass} autoComplete="off" /></Field><Field label="Ghi chú"><textarea name="note" className={textareaClass} defaultValue={row?.note || ""} /></Field>{error && <p role="alert" className="text-red-700">{error}</p>}<div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Đang lưu..." : "Lưu"}</Button><Button variant="outline" onClick={() => setEditing(null)}>Hủy</Button></div>
    </form></ModalShell>}
  </AdminPage>;
}
