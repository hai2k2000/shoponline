"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Named = { id: string; name: string };
type Line = { productId: string | null; categoryId: string | null; kind: "PERCENT" | "AMOUNT"; value: number };
type Row = { id: string; name: string; note: string | null; status: string; lines: Line[]; users: Named[] };
type ProductOption = { id: string; name: string; sku: string; price: number };
type UserOption = { id: string; name: string; percent: number; tableId: string | null };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const levelText = (line: Pick<Line, "kind" | "value">) => (line.kind === "PERCENT" ? `${line.value}%` : `${money(line.value)} đ/đơn vị`);

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/staff/commissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu bảng hoa hồng.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function CommissionsClient({ rows, products, categories, users, canWrite }: { rows: Row[]; products: ProductOption[]; categories: Named[]; users: UserOption[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [error, setError] = useState("");
  const productName = useMemo(() => new Map(products.map((product) => [product.id, product.name])), [products]);
  const categoryName = useMemo(() => new Map(categories.map((category) => [category.id, category.name])), [categories]);
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!status || row.status === status) && (!term || row.name.toLowerCase().includes(term) || row.users.some((user) => user.name.toLowerCase().includes(term))));

  async function changeStatus(row: Row, next: "ACTIVE" | "HIDDEN" | "ARCHIVED") {
    if (next === "ARCHIVED" && !window.confirm(`Xóa bảng hoa hồng ${row.name}? Nhân viên trong bảng quay về % hoa hồng riêng.`)) return;
    setError("");
    const message = await post({ action: "status", id: row.id, status: next });
    if (message) setError(message);
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Nhân viên / Bảng hoa hồng"
        title="Bảng hoa hồng"
        description="Đặt mức hoa hồng theo từng hàng hóa hoặc nhóm hàng (theo % doanh thu hoặc số tiền mỗi đơn vị bán) rồi gán cho nhân viên. Hàng không có trong bảng tính theo % hoa hồng riêng của nhân viên. Báo cáo nhân viên và bảng lương dùng mức này."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Bảng hoa hồng</Button> : null}
      />
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} bảng`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên bảng hoặc nhân viên" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="ACTIVE">Đang áp dụng</option><option value="HIDDEN">Ngừng áp dụng</option><option value="">Tất cả</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Bảng hoa hồng</th>
              <th className="px-4 py-3 font-semibold">Mức hoa hồng</th>
              <th className="px-4 py-3 font-semibold">Nhân viên áp dụng</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong>{row.name}</strong>{row.note ? <p className="text-xs text-slate-500">{row.note}</p> : null}</td>
                <td className="px-4 py-3">
                  <div className="flex max-w-md flex-wrap gap-1">
                    {row.lines.slice(0, 8).map((line) => (
                      <span key={`${line.productId}:${line.categoryId}`} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">
                        {line.productId ? productName.get(line.productId) || "Hàng đã xóa" : `Nhóm ${categoryName.get(line.categoryId || "") || "đã xóa"}`}
                        <strong className="ml-1 text-violet-700">{levelText(line)}</strong>
                      </span>
                    ))}
                    {row.lines.length > 8 ? <span className="text-xs text-slate-500">+{row.lines.length - 8} mức</span> : null}
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-600">{row.users.map((user) => user.name).join(", ") || "Chưa gán"}</td>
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
        {!filtered.length ? <EmptyState title="Chưa có bảng hoa hồng" description="Tạo bảng để tính hoa hồng theo từng món hoặc nhóm hàng." /> : null}
      </DataPanel>
      {editing ? <CommissionModal row={editing === "new" ? null : editing} products={products} categories={categories} users={users} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function CommissionModal({ row, products, categories, users, onClose, onSaved }: { row: Row | null; products: ProductOption[]; categories: Named[]; users: UserOption[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name || "");
  const [note, setNote] = useState(row?.note || "");
  const [lines, setLines] = useState<Line[]>(row?.lines || []);
  const [userIds, setUserIds] = useState<string[]>(row?.users.map((user) => user.id) || []);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const term = search.trim().toLowerCase();
  const matches = term ? products.filter((product) => !lines.some((line) => line.productId === product.id) && (product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term))).slice(0, 8) : [];
  const productById = new Map(products.map((product) => [product.id, product]));
  const categoryById = new Map(categories.map((item) => [item.id, item.name]));

  function update(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  }

  async function save() {
    if (busy) return;
    if (!name.trim()) return setError("Nhập tên bảng hoa hồng.");
    if (!lines.length) return setError("Thêm ít nhất một mức hoa hồng.");
    if (lines.some((line) => !(line.value > 0) || (line.kind === "PERCENT" && line.value > 100))) return setError("Mức hoa hồng phải lớn hơn 0 (tối đa 100%).");
    setBusy(true);
    setError("");
    const message = await post({ action: "save", id: row?.id || null, name: name.trim(), note: note.trim() || null, lines, userIds });
    setBusy(false);
    if (message) setError(message);
    else onSaved();
  }

  return (
    <ModalShell title={row ? `Sửa ${row.name}` : "Thêm bảng hoa hồng"} onClose={onClose} width="max-w-4xl" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Tên bảng *"><input className={inputClass} value={name} maxLength={80} placeholder="Hoa hồng pha chế" onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Ghi chú"><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></Field>
        </div>
        <section className="grid gap-2">
          <h3 className="font-semibold">Mức hoa hồng</h3>
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
            <div className="relative">
              <input aria-label="Thêm hàng hóa" className={`${inputClass} w-full`} value={search} placeholder="Tìm hàng hóa để thêm" onChange={(event) => setSearch(event.target.value)} />
              {matches.length ? (
                <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  {matches.map((product) => (
                    <li key={product.id}><button type="button" onClick={() => { setLines((current) => [...current, { productId: product.id, categoryId: null, kind: "PERCENT", value: 5 }]); setSearch(""); }} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"><span>{product.name} <span className="text-xs text-slate-500">{product.sku}</span></span><span className="text-slate-500">{money(product.price)}</span></button></li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="flex gap-2">
              <select aria-label="Thêm nhóm hàng" className={`${inputClass} min-w-0 flex-1`} value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Chọn nhóm hàng</option>
                {categories.filter((item) => !lines.some((line) => line.categoryId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <Button variant="outline" disabled={!category} onClick={() => { setLines((current) => [...current, { productId: null, categoryId: category, kind: "PERCENT", value: 3 }]); setCategory(""); }}>Thêm</Button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[560px] text-left">
              <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2">Hàng hóa / nhóm hàng</th><th className="px-3 py-2">Tính theo</th><th className="px-3 py-2 text-right">Mức</th><th className="px-3 py-2" /></tr></thead>
              <tbody>
                {lines.map((line, index) => {
                  const product = line.productId ? productById.get(line.productId) : null;
                  return (
                    <tr key={`${line.productId}:${line.categoryId}`} className="border-t border-slate-100">
                      <td className="px-3 py-2">{product ? <>{product.name} <span className="text-xs text-slate-500">{money(product.price)}</span></> : line.categoryId ? <span>Nhóm <strong>{categoryById.get(line.categoryId) || "đã xóa"}</strong></span> : "Hàng đã xóa"}</td>
                      <td className="px-3 py-2"><select aria-label="Tính theo" className={`${inputClass} h-9`} value={line.kind} onChange={(event) => update(index, { kind: event.target.value as Line["kind"] })}><option value="PERCENT">% doanh thu</option><option value="AMOUNT">Số tiền / đơn vị</option></select></td>
                      <td className="px-3 py-2 text-right"><input aria-label="Mức hoa hồng" inputMode="decimal" className={`${inputClass} h-9 w-28 text-right`} value={String(line.value)} onChange={(event) => update(index, { value: Number(event.target.value.replace(",", ".")) || 0 })} /></td>
                      <td className="px-3 py-2 text-right"><button type="button" aria-label="Bỏ mức này" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} className="grid size-8 place-items-center rounded hover:bg-slate-100"><X className="size-4" /></button></td>
                    </tr>
                  );
                })}
                {!lines.length ? <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">Tìm hàng hóa hoặc chọn nhóm hàng để thêm mức hoa hồng. Mức theo hàng hóa được ưu tiên hơn theo nhóm.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
        <section className="grid gap-2">
          <h3 className="font-semibold">Nhân viên áp dụng</h3>
          <div className="flex flex-wrap gap-2">
            {users.map((user) => {
              const active = userIds.includes(user.id);
              const elsewhere = !active && user.tableId && user.tableId !== row?.id;
              return (
                <button key={user.id} type="button" aria-pressed={active} title={elsewhere ? "Đang thuộc bảng khác, chọn để chuyển sang bảng này" : undefined} onClick={() => setUserIds((current) => (active ? current.filter((id) => id !== user.id) : [...current, user.id]))} className={`rounded-full border px-3 py-1.5 font-semibold ${active ? "border-violet-600 bg-violet-600 text-white" : elsewhere ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                  {user.name}{elsewhere ? " · bảng khác" : ""}
                </button>
              );
            })}
          </div>
        </section>
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
