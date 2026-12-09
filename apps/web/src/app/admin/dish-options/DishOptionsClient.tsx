"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Named = { id: string; name: string };
type Row = { id: string; name: string; multiple: boolean; allProducts: boolean; status: string; options: Array<{ name: string; price: number }>; categories: Named[]; products: Named[] };
type ProductOption = { id: string; name: string; sku: string };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/dish-options", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu nhóm ghi chú.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function DishOptionsClient({ rows, categories, products, canWrite }: { rows: Row[]; categories: Named[]; products: ProductOption[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [error, setError] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!status || row.status === status) && (!term || row.name.toLowerCase().includes(term) || row.options.some((option) => option.name.toLowerCase().includes(term))));

  async function changeStatus(row: Row, next: "ACTIVE" | "HIDDEN" | "ARCHIVED") {
    if (next === "ARCHIVED" && !window.confirm(`Xóa nhóm ghi chú ${row.name}? Các đơn đã gọi vẫn giữ ghi chú đã chọn.`)) return;
    setError("");
    const message = await post({ action: "status", id: row.id, status: next });
    if (message) setError(message);
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thực đơn / Ghi chú món"
        title="Ghi chú món (Tùy chọn)"
        description="Nhóm lựa chọn khi gọi món như mức đá, mức đường, size hoặc topping có giá thêm. Thu ngân, phòng bàn và khách gọi qua QR chọn nhanh, bếp thấy ngay trên phiếu."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Nhóm ghi chú</Button> : null}
      />
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} nhóm`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên nhóm hoặc ghi chú" />
        <SelectField label="Trạng thái áp dụng" value={status} onChange={setStatus}><option value="ACTIVE">Đang áp dụng</option><option value="HIDDEN">Không áp dụng</option><option value="">Tất cả</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Nhóm ghi chú</th>
              <th className="px-4 py-3 font-semibold">Ghi chú</th>
              <th className="px-4 py-3 font-semibold">Áp dụng cho</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong>{row.name}</strong><p className="text-xs text-slate-500">{row.multiple ? "Chọn nhiều" : "Chọn một"}</p></td>
                <td className="px-4 py-3"><div className="flex max-w-md flex-wrap gap-1">{row.options.map((option) => <span key={option.name} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{option.name}{option.price ? <strong className="ml-1 text-emerald-700">+{money(option.price)}</strong> : null}</span>)}</div></td>
                <td className="px-4 py-3 text-slate-600">{row.allProducts ? "Tất cả món" : [...row.categories.map((item) => `Danh mục ${item.name}`), ...row.products.map((item) => item.name)].join(", ")}</td>
                <td className="px-4 py-3">{row.status === "ACTIVE" ? <StatusBadge tone="emerald">Đang áp dụng</StatusBadge> : <StatusBadge tone="slate">Không áp dụng</StatusBadge>}</td>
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
        {!filtered.length ? <EmptyState title="Chưa có nhóm ghi chú" description="Tạo nhóm như Đá (ít đá, nhiều đá), Đường (ít đường, không đường) hoặc Topping (trân châu +5.000)." /> : null}
      </DataPanel>
      {editing ? <GroupModal row={editing === "new" ? null : editing} categories={categories} products={products} onClose={() => setEditing(null)} onDone={() => { setEditing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function GroupModal({ row, categories, products, onClose, onDone }: { row: Row | null; categories: Named[]; products: ProductOption[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(row?.name || "");
  const [multiple, setMultiple] = useState(row?.multiple ?? true);
  const [allProducts, setAllProducts] = useState(row?.allProducts ?? false);
  const [categoryIds, setCategoryIds] = useState<string[]>(row?.categories.map((item) => item.id) || []);
  const [productIds, setProductIds] = useState<string[]>(row?.products.map((item) => item.id) || []);
  const [options, setOptions] = useState(() => (row?.options.length ? row.options : [{ name: "", price: 0 }]).map((option, index) => ({ key: index, ...option })));
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const nextKey = useRef(options.length);
  const term = search.trim().toLowerCase();
  const matches = term ? products.filter((item) => !productIds.includes(item.id) && (item.name.toLowerCase().includes(term) || item.sku.toLowerCase().includes(term))).slice(0, 8) : [];
  const productName = new Map(products.map((item) => [item.id, item.name]));

  function addDraft() {
    const names = draft.split(",").map((value) => value.trim()).filter(Boolean);
    if (!names.length) return;
    setOptions((current) => [...current.filter((option) => option.name.trim()), ...names.map((value) => ({ key: nextKey.current++, name: value, price: 0 }))]);
    setDraft("");
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    const message = await post({ action: "save", id: row?.id || null, name, multiple, allProducts, categoryIds, productIds, options: options.filter((option) => option.name.trim()).map((option) => ({ name: option.name.trim(), price: option.price })) });
    setSaving(false);
    if (message) setError(message);
    else onDone();
  }

  return (
    <ModalShell title={row ? "Sửa nhóm ghi chú" : "Tạo nhóm ghi chú"} onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button onClick={() => void save()} disabled={saving || !name.trim()}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="Tên nhóm ghi chú"><input className={`${inputClass} w-full min-w-0`} value={name} maxLength={80} placeholder="Ví dụ: Đá, Đường, Topping" onChange={(event) => setName(event.target.value)} autoFocus /></Field>
          <Field label="Cách chọn">
            <select className={inputClass} value={multiple ? "multi" : "single"} onChange={(event) => setMultiple(event.target.value === "multi")}><option value="multi">Chọn nhiều</option><option value="single">Chọn một</option></select>
          </Field>
        </div>
        <section className="grid gap-2 rounded-lg border border-slate-200 p-3">
          <h3 className="font-semibold">Danh sách ghi chú</h3>
          <div className="flex gap-2">
            <input className={`${inputClass} w-full min-w-0`} value={draft} placeholder="Nhập và Enter để thêm, nhiều ghi chú cách nhau bằng dấu phẩy" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addDraft(); } }} />
            <Button variant="outline" onClick={addDraft}>Thêm</Button>
          </div>
          <table className="w-full text-left">
            <thead className="text-xs text-slate-500"><tr><th className="py-1">Ghi chú</th><th className="w-40 py-1">Giá thêm</th><th className="w-10" /></tr></thead>
            <tbody>
              {options.map((option) => (
                <tr key={option.key}>
                  <td className="py-1 pr-2"><input aria-label="Tên ghi chú" className={`${inputClass} w-full min-w-0`} value={option.name} maxLength={60} onChange={(event) => setOptions((current) => current.map((item) => item.key === option.key ? { ...item, name: event.target.value } : item))} /></td>
                  <td className="py-1 pr-2"><input aria-label="Giá thêm" className={`${inputClass} w-full min-w-0`} inputMode="numeric" value={option.price || ""} placeholder="0" onChange={(event) => setOptions((current) => current.map((item) => item.key === option.key ? { ...item, price: Number(event.target.value.replace(/\D/g, "")) || 0 } : item))} /></td>
                  <td className="py-1"><button type="button" aria-label="Xóa ghi chú" onClick={() => setOptions((current) => current.filter((item) => item.key !== option.key))} className="grid size-8 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-500">Giá thêm để trống nếu chỉ là ghi chú (ít đá). Có giá thì cộng vào giá món (trân châu +5.000).</p>
        </section>
        <section className="grid gap-2 rounded-lg border border-slate-200 p-3">
          <h3 className="font-semibold">Áp dụng cho</h3>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={allProducts} onChange={(event) => setAllProducts(event.target.checked)} />Tất cả món</label>
          {!allProducts ? (
            <>
              <div className="flex flex-wrap gap-2">
                {categories.map((category) => (
                  <label key={category.id} className={`cursor-pointer rounded-full border px-3 py-1 ${categoryIds.includes(category.id) ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200"}`}>
                    <input type="checkbox" className="sr-only" checked={categoryIds.includes(category.id)} onChange={(event) => setCategoryIds((current) => event.target.checked ? [...current, category.id] : current.filter((id) => id !== category.id))} />{category.name}
                  </label>
                ))}
              </div>
              <label className="relative block">
                <input className={`${inputClass} w-full`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm món để áp dụng riêng" aria-label="Tìm món" />
                {matches.length ? (
                  <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                    {matches.map((item) => <button key={item.id} type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => { setProductIds((current) => [...current, item.id]); setSearch(""); }}>{item.name} <span className="text-xs text-slate-500">{item.sku}</span></button>)}
                  </div>
                ) : null}
              </label>
              {productIds.length ? <div className="flex flex-wrap gap-1">{productIds.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5">{productName.get(id) || "Món"}<button type="button" aria-label="Bỏ món" className="text-slate-400 hover:text-red-600" onClick={() => setProductIds((current) => current.filter((item) => item !== id))}>×</button></span>)}</div> : null}
            </>
          ) : null}
        </section>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
