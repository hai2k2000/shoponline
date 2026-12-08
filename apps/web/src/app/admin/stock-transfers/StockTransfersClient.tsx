"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Branch = { id: string; name: string };
type ProductOption = { id: string; name: string; sku: string; stock: Record<string, number> };
type TransferRow = {
  id: string;
  code: string;
  fromBranchId: string;
  toBranchId: string;
  fromName: string;
  toName: string;
  status: string;
  note: string | null;
  totalQuantity: number;
  createdBy: string;
  createdAt: string;
  completedAt: string | null;
  items: Array<{ productId: string; quantity: number }>;
};

const qty = (value: number) => new Intl.NumberFormat("vi-VN").format(value || 0);
const timeText = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }) : "");

function statusBadge(status: string) {
  if (status === "COMPLETED") return <StatusBadge tone="emerald">Đã chuyển</StatusBadge>;
  if (status === "CANCELLED") return <StatusBadge tone="slate">Đã hủy</StatusBadge>;
  return <StatusBadge tone="amber">Phiếu tạm</StatusBadge>;
}

async function postJson(body: unknown) {
  const response = await fetch("/api/admin/stock-transfers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể lưu phiếu chuyển hàng.";
}

export function StockTransfersClient({ rows, products, branches, currentBranchId, myBranchIds, canWrite }: {
  rows: TransferRow[];
  products: ProductOption[];
  branches: Branch[];
  currentBranchId: string | null;
  myBranchIds: string[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [direction, setDirection] = useState("");
  const [editing, setEditing] = useState<TransferRow | "new" | null>(null);
  const [error, setError] = useState("");
  const filtered = rows.filter((row) => {
    const term = query.trim().toLowerCase();
    const matchesDirection = !direction || !currentBranchId || (direction === "out" ? row.fromBranchId === currentBranchId : row.toBranchId === currentBranchId);
    return (!term || row.code.toLowerCase().includes(term) || (row.note || "").toLowerCase().includes(term)) && (!status || row.status === status) && matchesDirection;
  });
  const enoughBranches = branches.length >= 2;

  async function cancel(row: TransferRow) {
    const message = row.status === "COMPLETED"
      ? `Hủy phiếu ${row.code}? Hàng sẽ được chuyển ngược từ ${row.toName} về ${row.fromName}.`
      : `Hủy phiếu tạm ${row.code}?`;
    if (!confirm(message)) return;
    setError("");
    const failure = await postJson({ action: "cancel", id: row.id });
    if (failure) setError(failure);
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho và hàng hóa / Chuyển hàng"
        title="Chuyển hàng"
        description="Chuyển hàng giữa các chi nhánh. Khi hoàn thành, tồn kho chi nhánh chuyển giảm và chi nhánh nhận tăng; tổng tồn của cửa hàng không đổi."
        action={canWrite && enoughBranches ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Tạo phiếu chuyển</Button> : null}
      />
      {!enoughBranches ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Cửa hàng mới có một chi nhánh. Thêm chi nhánh ở Thiết lập › Chi nhánh để chuyển hàng.</p> : null}
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} phiếu`}>
        <SearchField value={query} onChange={setQuery} placeholder="Mã phiếu, ghi chú" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="DRAFT">Phiếu tạm</option><option value="COMPLETED">Đã chuyển</option><option value="CANCELLED">Đã hủy</option></SelectField>
        {currentBranchId && enoughBranches ? <SelectField label="Chiều" value={direction} onChange={setDirection}><option value="">Tất cả</option><option value="out">Chuyển đi từ chi nhánh này</option><option value="in">Nhận về chi nhánh này</option></SelectField> : null}
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã phiếu</th>
              <th className="px-4 py-3 font-semibold">Thời gian</th>
              <th className="px-4 py-3 font-semibold">Từ chi nhánh</th>
              <th className="px-4 py-3 font-semibold">Tới chi nhánh</th>
              <th className="px-4 py-3 text-right font-semibold">Số lượng</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong className="font-mono">{row.code}</strong>{row.note ? <p className="text-xs text-slate-500">{row.note}</p> : null}</td>
                <td className="px-4 py-3">{timeText(row.completedAt || row.createdAt)}<p className="text-xs text-slate-500">{row.createdBy}</p></td>
                <td className="px-4 py-3">{row.fromName}</td>
                <td className="px-4 py-3">{row.toName}</td>
                <td className="px-4 py-3 text-right">{qty(row.totalQuantity)}</td>
                <td className="px-4 py-3">{statusBadge(row.status)}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditing(row)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50"><Eye className="size-4" />{canWrite && row.status === "DRAFT" ? "Mở" : "Xem"}</button>
                    {canWrite && row.status !== "CANCELLED" && myBranchIds.includes(row.fromBranchId) ? <button type="button" onClick={() => void cancel(row)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Hủy</button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có phiếu chuyển hàng" description="Tạo phiếu khi cần đưa hàng từ chi nhánh này sang chi nhánh khác." /> : null}
      </DataPanel>
      {editing ? (
        <TransferModal
          row={editing === "new" ? null : editing}
          products={products}
          branches={branches}
          myBranchIds={myBranchIds}
          defaultFrom={currentBranchId}
          canWrite={canWrite}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      ) : null}
    </AdminPage>
  );
}

function TransferModal({ row, products, branches, myBranchIds, defaultFrom, canWrite, onClose, onSaved }: {
  row: TransferRow | null;
  products: ProductOption[];
  branches: Branch[];
  myBranchIds: string[];
  defaultFrom: string | null;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editable = canWrite && (!row || row.status === "DRAFT");
  const fromChoices = branches.filter((branch) => myBranchIds.includes(branch.id));
  const [fromBranchId, setFromBranchId] = useState(row?.fromBranchId || (defaultFrom && myBranchIds.includes(defaultFrom) ? defaultFrom : fromChoices[0]?.id || ""));
  const [toBranchId, setToBranchId] = useState(row?.toBranchId || branches.find((branch) => branch.id !== fromBranchId)?.id || "");
  const [note, setNote] = useState(row?.note || "");
  const [lines, setLines] = useState<Map<string, number>>(() => new Map((row?.items || []).map((item) => [item.productId, item.quantity])));
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return products.filter((product) => !lines.has(product.id) && (product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term))).slice(0, 8);
  }, [lines, products, search]);
  const items = [...lines.entries()].map(([productId, quantity]) => ({ productId, quantity, product: productById.get(productId) })).filter((item) => item.product);
  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  const short = items.filter((item) => item.quantity > (item.product!.stock[fromBranchId] || 0));

  function setLine(productId: string, quantity: number | null) {
    setLines((current) => {
      const next = new Map(current);
      if (quantity === null) next.delete(productId);
      else next.set(productId, quantity);
      return next;
    });
  }

  async function save(complete: boolean) {
    if (saving || !editable) return;
    if (!fromBranchId || !toBranchId || fromBranchId === toBranchId) return setError("Chọn hai chi nhánh khác nhau.");
    if (!items.length) return setError("Thêm ít nhất một hàng hóa.");
    if (items.some((item) => item.quantity <= 0)) return setError("Số lượng chuyển phải lớn hơn 0.");
    if (complete && short.length) return setError(`${short[0].product!.name} không đủ tồn ở chi nhánh chuyển.`);
    setSaving(true);
    setError("");
    try {
      const failure = await postJson({ action: "save", id: row?.id || null, fromBranchId, toBranchId, note: note.trim() || null, items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })), complete });
      if (failure) setError(failure);
      else onSaved();
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  }

  const fromName = branches.find((branch) => branch.id === fromBranchId)?.name || row?.fromName || "";
  const toName = branches.find((branch) => branch.id === toBranchId)?.name || row?.toName || "";

  return (
    <ModalShell
      title={row ? `Phiếu chuyển hàng ${row.code}` : "Tạo phiếu chuyển hàng"}
      onClose={onClose}
      width="max-w-5xl"
      footer={editable ? (
        <>
          <Button variant="outline" onClick={onClose}>Đóng</Button>
          <Button variant="outline" onClick={() => void save(false)} disabled={saving}>Lưu tạm</Button>
          <Button onClick={() => void save(true)} disabled={saving}>{saving ? "Đang lưu..." : "Hoàn thành chuyển"}</Button>
        </>
      ) : null}
    >
      <div className="grid gap-4 text-sm">
        <div className="grid items-end gap-3 md:grid-cols-[1fr_auto_1fr_1fr]">
          <Field label="Từ chi nhánh">
            {editable ? (
              <select className={inputClass} value={fromBranchId} onChange={(event) => setFromBranchId(event.target.value)}>
                {fromChoices.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            ) : <p className="py-2 font-semibold">{fromName}</p>}
          </Field>
          <ArrowRight className="mb-3 hidden size-5 text-slate-400 md:block" aria-hidden />
          <Field label="Tới chi nhánh">
            {editable ? (
              <select className={inputClass} value={toBranchId} onChange={(event) => setToBranchId(event.target.value)}>
                {branches.filter((branch) => branch.id !== fromBranchId).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            ) : <p className="py-2 font-semibold">{toName}</p>}
          </Field>
          <Field label="Ghi chú">
            {editable ? <input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /> : <p className="py-2">{note || "—"}</p>}
          </Field>
        </div>
        {row && !editable ? <div className="flex flex-wrap gap-3 text-slate-600">{statusBadge(row.status)}<span>Tạo bởi {row.createdBy || "—"} lúc {timeText(row.createdAt)}</span>{row.completedAt ? <span>Chuyển lúc {timeText(row.completedAt)}</span> : null}</div> : null}

        {editable ? (
          <label className="relative block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Thêm hàng cần chuyển</span>
            <input className={`${inputClass} w-full`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm theo tên hoặc mã hàng" aria-label="Thêm hàng cần chuyển" />
            {matches.length ? (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
                {matches.map((product) => (
                  <li key={product.id}>
                    <button type="button" onClick={() => { setLine(product.id, 1); setSearch(""); }} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50">
                      <span>{product.name} <span className="text-xs text-slate-500">{product.sku}</span></span>
                      <span className="text-slate-500">Tồn {qty(product.stock[fromBranchId] || 0)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </label>
        ) : null}

        <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[640px] text-left">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr><th className="px-3 py-2">Mã hàng</th><th className="px-3 py-2">Tên hàng</th><th className="px-3 py-2 text-right">Tồn {fromName}</th><th className="px-3 py-2 text-right">Tồn {toName}</th><th className="px-3 py-2 text-right">SL chuyển</th><th className="w-10" /></tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const available = item.product!.stock[fromBranchId] || 0;
                return (
                  <tr key={item.productId} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-mono text-xs">{item.product!.sku}</td>
                    <td className="px-3 py-2">{item.product!.name}</td>
                    <td className="px-3 py-2 text-right text-slate-500">{qty(available)}</td>
                    <td className="px-3 py-2 text-right text-slate-500">{qty(item.product!.stock[toBranchId] || 0)}</td>
                    <td className="px-3 py-2 text-right">
                      {editable
                        ? <input aria-label={`Số lượng chuyển ${item.product!.name}`} className={`${inputClass} ml-auto w-24 text-right ${item.quantity > available ? "border-red-400" : ""}`} inputMode="numeric" value={item.quantity} onChange={(event) => setLine(item.productId, Number(event.target.value.replace(/\D/g, "")) || 0)} />
                        : qty(item.quantity)}
                    </td>
                    <td className="px-2 py-2">{editable ? <button type="button" aria-label={`Bỏ ${item.product!.name}`} onClick={() => setLine(item.productId, null)} className="grid size-8 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!items.length ? <p className="px-3 py-6 text-center text-slate-500">Chưa có hàng trong phiếu.</p> : null}
        </div>
        <p className="text-right font-semibold">Tổng số lượng chuyển: {qty(total)}</p>
        {editable && short.length ? <p className="text-xs font-semibold text-red-700">Ô viền đỏ: vượt tồn kho chi nhánh chuyển. Có thể lưu tạm, nhưng chưa hoàn thành được.</p> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
