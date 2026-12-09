"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, StatusBadge } from "@/components/admin/ui";

type Brand = { id: string; name: string; active: boolean; products: number };
type Attribute = { id: string; name: string; values: string[]; sortOrder: number };

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/products/meta", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function CatalogMetaClient({ brands, attributes, canWrite }: { brands: Brand[]; attributes: Attribute[]; canWrite: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"attributes" | "brands">("attributes");
  const [query, setQuery] = useState("");
  const [editingBrand, setEditingBrand] = useState<Brand | "new" | null>(null);
  const [editingAttribute, setEditingAttribute] = useState<Attribute | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const term = query.trim().toLowerCase();
  const shownBrands = brands.filter((brand) => !term || brand.name.toLowerCase().includes(term));
  const shownAttributes = attributes.filter((item) => !term || item.name.toLowerCase().includes(term) || item.values.some((value) => value.toLowerCase().includes(term)));

  async function run(body: unknown, confirmText?: string) {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    setError("");
    const message = await post(body);
    setBusy(false);
    if (message) setError(message);
    else router.refresh();
  }

  const tabClass = (active: boolean) => `px-4 py-2 text-sm font-semibold border-b-2 ${active ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700"}`;

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho và hàng hóa / Thuộc tính"
        title="Thuộc tính và thương hiệu"
        description="Khai báo sẵn thuộc tính chuẩn như Màu, Size, Chất liệu để tạo biến thể nhanh và xếp size đúng thứ tự; quản lý thương hiệu của hàng hóa."
        action={canWrite ? (tab === "attributes" ? <Button onClick={() => setEditingAttribute("new")}><Plus className="mr-2 size-4" />Thêm thuộc tính</Button> : <Button onClick={() => setEditingBrand("new")}><Plus className="mr-2 size-4" />Thêm thương hiệu</Button>) : null}
      />
      <div className="flex border-b border-slate-200">
        <button type="button" className={tabClass(tab === "attributes")} onClick={() => setTab("attributes")}>Thuộc tính ({attributes.length})</button>
        <button type="button" className={tabClass(tab === "brands")} onClick={() => setTab("brands")}>Thương hiệu ({brands.length})</button>
      </div>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={tab === "attributes" ? `${shownAttributes.length} thuộc tính` : `${shownBrands.length} thương hiệu`}>
        <SearchField value={query} onChange={setQuery} placeholder={tab === "attributes" ? "Tên thuộc tính hoặc giá trị" : "Tên thương hiệu"} />
      </FilterBar>
      {tab === "attributes" ? (
        <DataPanel>
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3 font-semibold">Thuộc tính</th><th className="px-4 py-3 font-semibold">Giá trị (theo thứ tự hiển thị)</th><th className="px-4 py-3 text-right font-semibold">Thao tác</th></tr></thead>
            <tbody>
              {shownAttributes.map((item) => (
                <tr key={item.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3 font-semibold">{item.name}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap gap-1.5">{item.values.map((value) => <StatusBadge key={value} tone="blue">{value}</StatusBadge>)}</div></td>
                  <td className="px-4 py-3">{canWrite ? <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setEditingAttribute(item)}><Pencil className="mr-1 size-4" />Sửa</Button><button type="button" aria-label={`Xóa ${item.name}`} disabled={busy} onClick={() => void run({ action: "deleteAttribute", id: item.id }, `Xóa thuộc tính ${item.name}? Biến thể đã tạo vẫn giữ thuộc tính của mình.`)} className="grid size-10 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shownAttributes.length ? (
            <div className="grid place-items-center gap-3 pb-8">
              <EmptyState title="Chưa có thuộc tính chuẩn" description="Thêm Màu, Size, Chất liệu để dùng lại khi tạo biến thể." />
              {canWrite && !attributes.length ? <Button disabled={busy} onClick={() => void run({ action: "seedAttributes" })}><Sparkles className="mr-2 size-4" />Thêm mẫu thời trang (Màu, Size, Chất liệu)</Button> : null}
            </div>
          ) : null}
        </DataPanel>
      ) : (
        <DataPanel>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3 font-semibold">Thương hiệu</th><th className="px-4 py-3 text-right font-semibold">Số hàng hóa</th><th className="px-4 py-3 font-semibold">Trạng thái</th><th className="px-4 py-3 text-right font-semibold">Thao tác</th></tr></thead>
            <tbody>
              {shownBrands.map((brand) => (
                <tr key={brand.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-semibold"><a className="hover:underline" href={`/admin/products?brandId=${brand.id}`}>{brand.name}</a></td>
                  <td className="px-4 py-3 text-right">{brand.products}</td>
                  <td className="px-4 py-3"><StatusBadge tone={brand.active ? "emerald" : "slate"}>{brand.active ? "Đang dùng" : "Ngừng dùng"}</StatusBadge></td>
                  <td className="px-4 py-3">{canWrite ? <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setEditingBrand(brand)}><Pencil className="mr-1 size-4" />Sửa</Button><Button variant="outline" disabled={busy} onClick={() => void run({ action: "brandStatus", id: brand.id, active: !brand.active })}>{brand.active ? "Ngừng dùng" : "Dùng lại"}</Button></div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shownBrands.length ? <EmptyState title="Chưa có thương hiệu" description="Bấm Thêm thương hiệu, sau đó chọn thương hiệu khi tạo hoặc sửa hàng hóa." /> : null}
        </DataPanel>
      )}
      {editingBrand ? <BrandModal brand={editingBrand === "new" ? null : editingBrand} onClose={() => setEditingBrand(null)} onSaved={() => { setEditingBrand(null); router.refresh(); }} /> : null}
      {editingAttribute ? <AttributeModal attribute={editingAttribute === "new" ? null : editingAttribute} nextOrder={attributes.length} onClose={() => setEditingAttribute(null)} onSaved={() => { setEditingAttribute(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function BrandModal({ brand, onClose, onSaved }: { brand: Brand | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(brand?.name || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (busy) return;
    if (!name.trim()) return setError("Nhập tên thương hiệu.");
    setBusy(true);
    const message = await post({ action: "saveBrand", id: brand?.id || null, name: name.trim() });
    setBusy(false);
    if (message) setError(message);
    else onSaved();
  }
  return (
    <ModalShell title={brand ? `Sửa thương hiệu ${brand.name}` : "Thêm thương hiệu"} onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <Field label="Tên thương hiệu *"><input className={inputClass} autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function AttributeModal({ attribute, nextOrder, onClose, onSaved }: { attribute: Attribute | null; nextOrder: number; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(attribute?.name || "");
  const [values, setValues] = useState(attribute?.values.join(", ") || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = values.split(",").map((value) => value.trim()).filter(Boolean);
  async function save() {
    if (busy) return;
    if (!name.trim() || !list.length) return setError("Nhập tên thuộc tính và ít nhất một giá trị.");
    setBusy(true);
    const message = await post({ action: "saveAttribute", id: attribute?.id || null, name: name.trim(), values: list, sortOrder: attribute?.sortOrder ?? nextOrder });
    setBusy(false);
    if (message) setError(message);
    else onSaved();
  }
  return (
    <ModalShell title={attribute ? `Sửa thuộc tính ${attribute.name}` : "Thêm thuộc tính"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <Field label="Tên thuộc tính *"><input className={inputClass} autoFocus value={name} maxLength={30} placeholder="Size" onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Giá trị, cách nhau bằng dấu phẩy *"><textarea className={`${inputClass} h-24 py-2`} value={values} placeholder="S, M, L, XL" onChange={(event) => setValues(event.target.value)} /></Field>
        <p className="text-slate-500">Thứ tự nhập là thứ tự hiển thị trên lưới tồn kho và báo cáo (ví dụ size S trước M).</p>
        {list.length ? <div className="flex flex-wrap gap-1.5">{list.map((value, index) => <StatusBadge key={`${value}-${index}`} tone="blue">{value}</StatusBadge>)}</div> : null}
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
