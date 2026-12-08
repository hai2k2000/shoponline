"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type ProductOption = { id: string; name: string; sku: string; salePrice: number; costPrice: number; categoryName: string | null };
type GroupOption = { id: string; name: string };
type BookRow = {
  id: string;
  name: string;
  customerGroupId: string | null;
  customerGroupName: string | null;
  startDate: string;
  endDate: string;
  status: string;
  note: string | null;
  expired: boolean;
  items: Array<{ productId: string; price: number }>;
};

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const dateText = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

function periodText(row: BookRow) {
  if (!row.startDate && !row.endDate) return "Không giới hạn";
  return `${row.startDate ? dateText(row.startDate) : "…"} – ${row.endDate ? dateText(row.endDate) : "…"}`;
}

export function PriceBooksClient({ rows, products, groups, canWrite }: { rows: BookRow[]; products: ProductOption[]; groups: GroupOption[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<BookRow | "new" | null>(null);
  const [error, setError] = useState("");
  const filtered = rows.filter((row) => {
    const term = query.trim().toLowerCase();
    const state = row.expired ? "EXPIRED" : row.status;
    return (!term || row.name.toLowerCase().includes(term)) && (!status || state === status);
  });

  async function archive(row: BookRow) {
    if (!confirm(`Lưu trữ bảng giá "${row.name}"? Thu ngân sẽ không chọn được bảng giá này nữa.`)) return;
    setError("");
    const response = await fetch("/api/admin/price-books", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "archive", id: row.id }) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) setError(data.error || "Không thể lưu trữ bảng giá.");
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho và hàng hóa / Bảng giá"
        title="Bảng giá"
        description="Thiết lập giá riêng theo thời gian hoặc theo nhóm khách hàng. Thu ngân chọn bảng giá khi bán; khách thuộc nhóm sẽ tự áp bảng giá của nhóm."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Tạo bảng giá</Button> : null}
      />
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} bảng giá`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên bảng giá" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="ACTIVE">Đang áp dụng</option><option value="HIDDEN">Tạm ngừng</option><option value="EXPIRED">Hết hạn</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Tên bảng giá</th>
              <th className="px-4 py-3 font-semibold">Hiệu lực</th>
              <th className="px-4 py-3 font-semibold">Nhóm khách</th>
              <th className="px-4 py-3 text-right font-semibold">Số hàng</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong>{row.name}</strong>{row.note ? <p className="text-xs text-slate-500">{row.note}</p> : null}</td>
                <td className="px-4 py-3">{periodText(row)}</td>
                <td className="px-4 py-3">{row.customerGroupName || "Tất cả khách"}</td>
                <td className="px-4 py-3 text-right">{row.items.length}</td>
                <td className="px-4 py-3">{row.expired ? <StatusBadge tone="slate">Hết hạn</StatusBadge> : row.status === "ACTIVE" ? <StatusBadge tone="emerald">Đang áp dụng</StatusBadge> : <StatusBadge tone="amber">Tạm ngừng</StatusBadge>}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditing(row)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50"><Pencil className="size-4" />{canWrite ? "Sửa" : "Xem"}</button>
                    {canWrite ? <button type="button" onClick={() => void archive(row)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Lưu trữ</button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có bảng giá" description="Tạo bảng giá cho khách sỉ, giờ vàng hoặc chương trình theo mùa." /> : null}
      </DataPanel>
      {editing ? <PriceBookModal row={editing === "new" ? null : editing} products={products} groups={groups} canWrite={canWrite} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function PriceBookModal({ row, products, groups, canWrite, onClose, onSaved }: { row: BookRow | null; products: ProductOption[]; groups: GroupOption[]; canWrite: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name || "");
  const [customerGroupId, setCustomerGroupId] = useState(row?.customerGroupId || "");
  const [startDate, setStartDate] = useState(row?.startDate || "");
  const [endDate, setEndDate] = useState(row?.endDate || "");
  const [active, setActive] = useState(row ? row.status === "ACTIVE" : true);
  const [note, setNote] = useState(row?.note || "");
  const [prices, setPrices] = useState<Map<string, number>>(() => new Map((row?.items || []).map((item) => [item.productId, item.price])));
  const [search, setSearch] = useState("");
  const [percent, setPercent] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return products.filter((product) => !prices.has(product.id) && (product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term))).slice(0, 8);
  }, [prices, products, search]);
  const items = [...prices.entries()].map(([productId, price]) => ({ product: productById.get(productId), productId, price })).filter((item) => item.product);

  function setPrice(productId: string, price: number | null) {
    setPrices((current) => {
      const next = new Map(current);
      if (price === null) next.delete(productId);
      else next.set(productId, price);
      return next;
    });
  }

  function addAll() {
    setPrices((current) => {
      const next = new Map(current);
      for (const product of products) if (!next.has(product.id)) next.set(product.id, product.salePrice);
      return next;
    });
  }

  function applyPercent() {
    setPrices((current) => new Map([...current.keys()].map((id) => [id, Math.max(0, Math.round(((productById.get(id)?.salePrice || 0) * (100 + percent)) / 100))])));
  }

  async function save() {
    if (saving || !canWrite) return;
    if (!name.trim()) return setError("Nhập tên bảng giá.");
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/price-books", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "save", id: row?.id || null, name: name.trim(), customerGroupId: customerGroupId || null, startDate: startDate || null, endDate: endDate || null, status: active ? "ACTIVE" : "HIDDEN", note: note.trim() || null, items: items.map((item) => ({ productId: item.productId, price: item.price })) }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setError(data.error || "Không thể lưu bảng giá.");
      else onSaved();
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      title={row ? `Bảng giá ${row.name}` : "Tạo bảng giá"}
      onClose={onClose}
      width="max-w-5xl"
      footer={canWrite ? <><Button variant="outline" onClick={onClose}>Huỷ</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></> : null}
    >
      <div className="grid gap-4 text-sm">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Tên bảng giá *"><input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Giá sỉ, Giờ vàng..." /></Field>
          <Field label="Từ ngày"><input type="date" className={inputClass} value={startDate} onChange={(event) => setStartDate(event.target.value)} /></Field>
          <Field label="Đến ngày"><input type="date" className={inputClass} value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} /></Field>
          <Field label="Áp dụng cho nhóm khách"><select className={inputClass} value={customerGroupId} onChange={(event) => setCustomerGroupId(event.target.value)}><option value="">Tất cả khách</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></Field>
          <Field label="Ghi chú"><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 font-semibold text-slate-700"><input type="checkbox" className="size-4" checked={active} onChange={(event) => setActive(event.target.checked)} />Đang áp dụng</label>
        </div>

        {canWrite ? (
          <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
            <label className="relative min-w-64 flex-1">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Thêm hàng vào bảng giá</span>
              <input className={`${inputClass} w-full`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm theo tên hoặc mã hàng" aria-label="Thêm hàng vào bảng giá" />
              {matches.length ? (
                <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
                  {matches.map((product) => <li key={product.id}><button type="button" onClick={() => { setPrice(product.id, product.salePrice); setSearch(""); }} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"><span>{product.name} <span className="text-xs text-slate-500">{product.sku}</span></span><span className="text-slate-500">{money(product.salePrice)}</span></button></li>)}
                </ul>
              ) : null}
            </label>
            <Button variant="outline" onClick={addAll}>Thêm tất cả hàng</Button>
            <label className="grid gap-1 text-xs font-semibold text-slate-600">% so với giá bán<input className={`${inputClass} w-24`} type="number" value={percent} min={-100} max={500} onChange={(event) => setPercent(Number(event.target.value) || 0)} /></label>
            <Button variant="outline" disabled={!items.length} onClick={applyPercent}>Áp dụng cho tất cả</Button>
          </div>
        ) : null}

        <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[640px] text-left">
            <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Mã hàng</th><th className="px-3 py-2">Tên hàng</th><th className="px-3 py-2 text-right">Giá vốn</th><th className="px-3 py-2 text-right">Giá chung</th><th className="px-3 py-2 text-right">Giá bảng này</th><th className="w-10" /></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.productId} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-mono text-xs">{item.product!.sku}</td>
                  <td className="px-3 py-2">{item.product!.name}</td>
                  <td className="px-3 py-2 text-right text-slate-500">{money(item.product!.costPrice)}</td>
                  <td className="px-3 py-2 text-right text-slate-500">{money(item.product!.salePrice)}</td>
                  <td className="px-3 py-2 text-right"><input aria-label={`Giá ${item.product!.name}`} disabled={!canWrite} className={`${inputClass} ml-auto w-32 text-right ${item.price < item.product!.costPrice ? "border-amber-400" : ""}`} inputMode="numeric" value={item.price} onChange={(event) => setPrice(item.productId, Number(event.target.value.replace(/\D/g, "")) || 0)} /></td>
                  <td className="px-2 py-2">{canWrite ? <button type="button" aria-label={`Bỏ ${item.product!.name}`} onClick={() => setPrice(item.productId, null)} className="grid size-8 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!items.length ? <p className="px-3 py-6 text-center text-slate-500">Chưa có hàng. Hàng không có trong bảng giá sẽ bán theo giá chung.</p> : null}
        </div>
        {items.some((item) => item.price < item.product!.costPrice) ? <p className="text-xs font-semibold text-amber-700">Ô viền vàng: giá thấp hơn giá vốn.</p> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
