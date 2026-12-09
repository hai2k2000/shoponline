"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Factory, XCircle } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge, textareaClass } from "@/components/admin/ui";

type Row = { id: string; code: string; status: string; productName: string; sku: string; quantity: number; totalValue: number; branchName: string | null; note: string | null; createdBy: string | null; createdAt: string; inputs: Array<{ name: string; quantity: number; total: number }> };
type Component = { id: string; name: string; unit: string; quantity: number; costPrice: number; available: number };
type Product = { id: string; name: string; sku: string; unit: string; components: Component[] };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const timeText = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/productions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu phiếu sản xuất.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function ProductionsClient({ rows, products, canWrite, branchName }: { rows: Row[]; products: Product[]; canWrite: boolean; branchName: string | null }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!term || [row.code, row.productName, row.sku, row.note].some((value) => (value || "").toLowerCase().includes(term))) && (!status || row.status === status));

  async function cancel(row: Row) {
    if (!window.confirm(`Hủy phiếu sản xuất ${row.code}? Thành phẩm sẽ bị trừ ${row.quantity} và nguyên liệu được nhập lại kho.`)) return;
    setError("");
    const message = await post({ action: "cancel", id: row.id });
    if (message) setError(message);
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho hàng / Sản xuất"
        title="Sản xuất"
        description="Làm hàng sản xuất (cốt cà phê, syrup, bánh tự làm) từ nguyên liệu: xuất nguyên liệu theo định lượng, nhập thành phẩm và tính giá vốn."
        action={canWrite && products.length ? <Button onClick={() => setCreating(true)}><Factory className="mr-2 size-4" />Tạo phiếu sản xuất</Button> : null}
      />
      {!products.length ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Chưa có hàng sản xuất. Mở <Link href="/admin/products" className="font-semibold underline">Hàng hóa</Link>, chọn hàng › Định lượng › Hàng sản xuất và thêm nguyên liệu.</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} phiếu`}>
        <SearchField value={query} onChange={setQuery} placeholder="Mã phiếu, hàng sản xuất, ghi chú" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="COMPLETED">Hoàn thành</option><option value="CANCELLED">Đã hủy</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã phiếu</th>
              <th className="px-4 py-3 font-semibold">Thời gian</th>
              <th className="px-4 py-3 font-semibold">Hàng sản xuất</th>
              <th className="px-4 py-3 text-right font-semibold">Số lượng</th>
              <th className="px-4 py-3 text-right font-semibold">Giá trị</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <Fragment key={row.id}>
                <tr className="cursor-pointer border-t border-slate-100 align-top hover:bg-slate-50/60" onClick={() => setExpanded(expanded === row.id ? null : row.id)}>
                  <td className="px-4 py-3 font-mono font-semibold"><span className="inline-flex items-center gap-1">{expanded === row.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{row.code}</span></td>
                  <td className="whitespace-nowrap px-4 py-3">{timeText(row.createdAt)}</td>
                  <td className="px-4 py-3">{row.productName}<p className="font-mono text-xs text-slate-500">{row.sku}</p></td>
                  <td className="px-4 py-3 text-right font-semibold">{row.quantity}</td>
                  <td className="px-4 py-3 text-right">{money(row.totalValue)}</td>
                  <td className="px-4 py-3">{row.status === "COMPLETED" ? <StatusBadge tone="emerald">Hoàn thành</StatusBadge> : <StatusBadge tone="slate">Đã hủy</StatusBadge>}</td>
                  <td className="px-4 py-3 text-right">{canWrite && row.status === "COMPLETED" ? <button type="button" onClick={(event) => { event.stopPropagation(); void cancel(row); }} className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50"><XCircle className="size-4" />Hủy</button> : null}</td>
                </tr>
                {expanded === row.id ? (
                  <tr className="bg-slate-50/70">
                    <td colSpan={7} className="px-6 py-3">
                      <p className="mb-2 text-xs text-slate-500">{row.branchName ? `Chi nhánh ${row.branchName}` : ""}{row.createdBy ? ` · Người tạo ${row.createdBy}` : ""}{row.note ? ` · ${row.note}` : ""}</p>
                      <table className="w-full max-w-xl text-sm"><thead className="text-slate-500"><tr><th className="py-1 text-left font-semibold">Nguyên liệu đã xuất</th><th className="py-1 text-right font-semibold">Số lượng</th><th className="py-1 text-right font-semibold">Giá trị</th></tr></thead>
                        <tbody>{row.inputs.map((input) => <tr key={input.name}><td className="py-1">{input.name}</td><td className="py-1 text-right">{input.quantity}</td><td className="py-1 text-right">{money(input.total)}</td></tr>)}</tbody>
                      </table>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có phiếu sản xuất" description="Bấm Tạo phiếu sản xuất, chọn hàng sản xuất và số lượng cần làm." /> : null}
      </DataPanel>
      {creating ? <CreateModal products={products} branchName={branchName} onClose={() => setCreating(false)} onDone={() => { setCreating(false); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function CreateModal({ products, branchName, onClose, onDone }: { products: Product[]; branchName: string | null; onClose: () => void; onDone: () => void }) {
  const [productId, setProductId] = useState(products[0]?.id || "");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const product = products.find((item) => item.id === productId) || null;
  const lines = (product?.components || []).map((row) => ({ ...row, need: row.quantity * quantity }));
  const short = lines.filter((row) => row.need > row.available);
  const cost = lines.reduce((sum, row) => sum + row.need * row.costPrice, 0);

  async function save() {
    if (saving || !product) return;
    setSaving(true);
    setError("");
    const message = await post({ action: "create", productId: product.id, quantity, note: note.trim() || null });
    setSaving(false);
    if (message) setError(message);
    else onDone();
  }

  return (
    <ModalShell title="Tạo phiếu sản xuất" onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving || !product || quantity < 1 || short.length > 0}>{saving ? "Đang lưu..." : "Hoàn thành"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]">
          <Field label="Hàng sản xuất">
            <select className={`${inputClass} w-full min-w-0`} value={productId} onChange={(event) => setProductId(event.target.value)}>
              {products.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.sku})</option>)}
            </select>
          </Field>
          <Field label={`Số lượng (${product?.unit || ""})`}><input className={`${inputClass} w-full min-w-0`} inputMode="numeric" value={quantity || ""} onChange={(event) => setQuantity(Math.min(100_000, Number(event.target.value.replace(/\D/g, "")) || 0))} /></Field>
        </div>
        {branchName ? <p className="text-xs text-slate-500">Xuất nguyên liệu và nhập thành phẩm tại chi nhánh {branchName}.</p> : null}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Nguyên liệu</th><th className="px-3 py-2 text-right">Cần</th><th className="px-3 py-2 text-right">Tồn</th><th className="px-3 py-2 text-right">Giá trị</th></tr></thead>
            <tbody>
              {lines.map((row) => (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{row.name}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${row.need > row.available ? "text-red-600" : ""}`}>{row.need} {row.unit}</td>
                  <td className="px-3 py-2 text-right">{row.available}</td>
                  <td className="px-3 py-2 text-right">{money(row.need * row.costPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Giá vốn thành phẩm: <strong>{money(quantity ? cost / quantity : 0)}</strong> / {product?.unit} · Tổng {money(cost)}</p>
        {short.length ? <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">Không đủ nguyên liệu: {short.map((row) => row.name).join(", ")}.</p> : null}
        <Field label="Ghi chú"><textarea className={`${textareaClass} min-h-16 w-full`} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
