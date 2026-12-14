"use client";

import { perGram, perKg } from "@/lib/weight";
import { printHref } from "@/lib/print-templates";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, Pagination, SearchField, SelectField, StatCard, StatusBadge, textareaClass, type Tone } from "@/components/admin/ui";

type SupplierOption = { id: string; name: string };
type ProductOption = { id: string; name: string; sku: string; costPrice: number; stock: number; trackExpiry: boolean; soldByWeight: boolean };
type PurchaseItem = { productId: string; productName: string; sku: string | null; quantity: number; costPrice: number; total: number; batchCode: string | null; expiryDate: string | null };
type PurchaseRow = { id: string; code: string; supplierId: string | null; supplier: string; status: string; subtotal: number; discount: number; shippingFee: number; total: number; paidAmount: number; debtRemaining: number; expectedAt: string | null; receivedAt: string | null; note: string | null; items: PurchaseItem[] };
type ModalState = { mode: "create" } | { mode: "edit"; row: PurchaseRow } | { mode: "receive"; row: PurchaseRow } | { mode: "detail"; row: PurchaseRow } | null;
type InitialPurchase = { productId?: string; quantity?: number; note?: string };
type SortKey = "code" | "supplier" | "total" | "expectedAt" | "receivedAt" | "status";

const statuses = ["DRAFT", "ORDERED", "RECEIVED", "CANCELLED"];
const pageSize = 12;

export function PurchasesClient({
  rows,
  suppliers,
  products,
  sessionToken,
  initialProductId = "",
  initialQuery = "",
  initialQuantity = 1,
  initialNote = "",
  initialOpen = false,
}: {
  rows: PurchaseRow[];
  suppliers: SupplierOption[];
  products: ProductOption[];
  sessionToken: string;
  initialProductId?: string;
  initialQuery?: string;
  initialQuantity?: number;
  initialNote?: string;
  initialOpen?: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("expectedAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalState>(initialOpen ? { mode: "create" } : null);
  const initialPurchase = useMemo<InitialPurchase>(() => ({ productId: initialProductId, quantity: initialQuantity, note: initialNote }), [initialNote, initialProductId, initialQuantity]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows
      .filter((row) => {
        const values = [row.code, row.supplier, row.note || "", ...row.items.map((item) => item.productName), ...row.items.map((item) => item.sku || "")];
        const matchesTerm = !term || values.some((value) => value.toLowerCase().includes(term));
        return matchesTerm && (!status || row.status === status);
      })
      .sort((left, right) => comparePurchases(left, right, sortKey, sortDirection));
  }, [query, rows, sortDirection, sortKey, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const orderedCount = rows.filter((row) => row.status === "ORDERED").length;
  const receivedRows = rows.filter((row) => row.status === "RECEIVED");
  const cancelledCount = rows.filter((row) => row.status === "CANCELLED").length;
  const receivedTotal = receivedRows.reduce((sum, row) => sum + row.total, 0);

  function resetPage() {
    setPage(1);
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho hàng / Nhập hàng"
        title="Đơn nhập hàng"
        description="Lập phiếu nhập từ nhà cung cấp, theo dõi lịch nhận và cập nhật tồn kho khi hàng về."
        action={<Button onClick={() => setModal({ mode: "create" })}><Plus className="mr-2 size-4" />Tạo đơn nhập</Button>}
      />

      {initialOpen ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Đang tạo đơn nhập từ cảnh báo tồn thấp. Kiểm tra nhà cung cấp, ngày dự kiến và giá nhập trước khi lưu.
        </div>
      ) : null}

      {initialQuery ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Đang mở đơn nhập theo từ khóa <span className="font-mono">{initialQuery}</span>.
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Tổng đơn nhập" value={rows.length} hint={`${filtered.length} đang hiển thị`} />
        <StatCard label="Đã đặt" value={orderedCount} tone={orderedCount ? "amber" : "slate"} hint="Chờ nhận hàng" />
        <StatCard label="Đã nhận" value={receivedRows.length} tone="emerald" hint="Đã cập nhật tồn kho" />
        <StatCard label="Giá trị đã nhận" value={money(receivedTotal)} tone={receivedTotal ? "blue" : "slate"} hint={`${cancelledCount} đơn đã hủy`} />
      </section>

      <FilterBar resultText={`${filtered.length} / ${rows.length} đơn`}>
        <SearchField value={query} onChange={(value) => { setQuery(value); resetPage(); }} placeholder="Mã nhập, nhà cung cấp, sản phẩm, SKU" />
        <SelectField label="Trạng thái" value={status} onChange={(value) => { setStatus(value); resetPage(); }}>
          <option value="">Tất cả</option>
          {statuses.map((item) => <option key={item} value={item}>{viStatus(item)}</option>)}
        </SelectField>
        <SelectField label="Sắp xếp" value={`${sortKey}:${sortDirection}`} onChange={(value) => { const [key, direction] = value.split(":") as [SortKey, "asc" | "desc"]; setSortKey(key); setSortDirection(direction); resetPage(); }}>
          <option value="expectedAt:desc">Dự kiến mới trước</option>
          <option value="expectedAt:asc">Dự kiến cũ trước</option>
          <option value="total:desc">Giá trị cao trước</option>
          <option value="supplier:asc">Nhà cung cấp A-Z</option>
          <option value="status:asc">Trạng thái A-Z</option>
        </SelectField>
      </FilterBar>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <strong className="text-sm">{filtered.length} đơn nhập đang lọc</strong>
        <a className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" href={purchaseExportHref(query, status)}>Tải CSV</a>
      </div>

      <DataPanel>
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <SortableTh label="Mã nhập" active={sortKey === "code"} direction={sortDirection} onClick={() => toggleSort("code", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="Nhà cung cấp" active={sortKey === "supplier"} direction={sortDirection} onClick={() => toggleSort("supplier", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <th className="px-4 py-3 font-semibold">Sản phẩm</th>
              <SortableTh label="Tổng tiền" active={sortKey === "total"} direction={sortDirection} onClick={() => toggleSort("total", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="Dự kiến" active={sortKey === "expectedAt"} direction={sortDirection} onClick={() => toggleSort("expectedAt", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="Trạng thái" active={sortKey === "status"} direction={sortDirection} onClick={() => toggleSort("status", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <strong>{row.code}</strong>
                  <p className="mt-1 max-w-60 truncate text-xs text-slate-500">{row.note || "Không có ghi chú"}</p>
                </td>
                <td className="px-4 py-3">
                  <strong>{row.supplier}</strong>
                  {row.supplierId ? <p className="mt-1"><a className="text-xs font-semibold text-emerald-700 hover:underline" href={`/admin/suppliers?search=${encodeURIComponent(row.supplier)}`}>Mở nhà cung cấp</a></p> : null}
                </td>
                <td className="px-4 py-3">
                  <div className="grid gap-1">
                    {row.items.slice(0, 2).map((item) => <span key={`${row.id}-${item.productName}-${item.quantity}`}>{item.productName} x{item.quantity}</span>)}
                    {row.items.length > 2 ? <span className="text-xs text-slate-500">+{row.items.length - 2} sản phẩm khác</span> : null}
                  </div>
                </td>
                <td className="px-4 py-3 font-semibold">{money(row.total)}{row.status === "RECEIVED" && row.total - row.paidAmount > 0 ? <p className="mt-1 text-xs font-normal text-amber-700">{row.debtRemaining > 0 ? `Còn nợ ${money(row.debtRemaining)}` : row.supplierId ? "Đã trả đủ qua công nợ" : `Chưa trả ${money(row.total - row.paidAmount)}`}</p> : null}</td>
                <td className="px-4 py-3">{row.expectedAt ? dateText(row.expectedAt) : "-"}</td>
                <td className="px-4 py-3"><StatusBadge tone={statusTone(row.status)}>{viStatus(row.status)}</StatusBadge></td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="outline" onClick={() => setModal({ mode: "detail", row })}>Xem</Button>
                    <PurchaseActions row={row} sessionToken={sessionToken} onEdit={() => setModal({ mode: "edit", row })} onReceive={() => setModal({ mode: "receive", row })} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visibleRows.length ? <EmptyState title="Chưa có đơn nhập phù hợp" description="Thử đổi bộ lọc, từ khóa tìm kiếm hoặc tạo đơn nhập mới từ nút Tạo đơn nhập." /> : null}
        <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>

      {modal?.mode === "create" || modal?.mode === "edit" ? <PurchaseEditor row={modal.mode === "edit" ? modal.row : null} suppliers={suppliers} products={products} initial={initialPurchase} onClose={() => setModal(null)} /> : null}
      {modal?.mode === "receive" ? <ReceiveDialog row={modal.row} onClose={() => setModal(null)} /> : null}
      {modal?.mode === "detail" ? <PurchaseDetail row={modal.row} sessionToken={sessionToken} onClose={() => setModal(null)} onEdit={() => setModal({ mode: "edit", row: modal.row })} onReceive={() => setModal({ mode: "receive", row: modal.row })} /> : null}
    </AdminPage>
  );
}

async function postPurchase(body: unknown) {
  try {
    const response = await fetch("/api/admin/purchases/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu phiếu nhập.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

function moneyInput(value: string) {
  return Number(value.replace(/\D/g, "")) || 0;
}

type Line = { productId: string; quantity: number; costPrice: number; batchCode?: string | null; expiryDate?: string | null };

function PurchaseEditor({ row, suppliers, products, initial, onClose }: { row: PurchaseRow | null; suppliers: SupplierOption[]; products: ProductOption[]; initial: InitialPurchase; onClose: () => void }) {
  const router = useRouter();
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const [supplierId, setSupplierId] = useState(row?.supplierId || "");
  const [expectedAt, setExpectedAt] = useState(row?.expectedAt ? row.expectedAt.slice(0, 10) : "");
  const [note, setNote] = useState(row?.note ?? initial.note ?? "");
  const [lines, setLines] = useState<Line[]>(() => {
    if (row) return row.items.map((item) => ({ productId: item.productId, quantity: item.quantity, costPrice: item.costPrice, batchCode: item.batchCode, expiryDate: item.expiryDate }));
    const seed = initial.productId ? productById.get(initial.productId) : undefined;
    return seed ? [{ productId: seed.id, quantity: Math.max(1, initial.quantity || 1), costPrice: seed.costPrice }] : [];
  });
  const [discount, setDiscount] = useState(row?.discount || 0);
  const [shippingFee, setShippingFee] = useState(row?.shippingFee || 0);
  const [paidAmount, setPaidAmount] = useState<number | null>(null);
  const [fund, setFund] = useState("CASH");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return products.filter((product) => (product.trackExpiry || !lines.some((line) => line.productId === product.id)) && (product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term))).slice(0, 8);
  }, [lines, products, search]);
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.costPrice, 0);
  const total = Math.max(0, subtotal - discount) + shippingFee;
  const paid = paidAmount ?? total;

  function update(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, at) => (at === index ? { ...line, ...patch } : line)));
  }

  async function save(receive: boolean) {
    if (saving) return;
    if (!lines.length) return setError("Thêm ít nhất một mặt hàng.");
    if (lines.some((line) => line.quantity <= 0)) return setError("Số lượng nhập phải lớn hơn 0.");
    const missingLot = lines.find((line) => productById.get(line.productId)?.trackExpiry && (!line.batchCode?.trim() || !line.expiryDate));
    if (missingLot) return setError(`${productById.get(missingLot.productId)?.name} quản lý theo lô: nhập số lô và hạn sử dụng.`);
    if (discount > subtotal) return setError("Giảm giá không được lớn hơn tổng tiền hàng.");
    if (receive && paid > total) return setError("Tiền trả không được lớn hơn tổng phiếu nhập.");
    if (receive && paid < total && !supplierId) return setError("Chọn nhà cung cấp để ghi công nợ phần chưa trả, hoặc trả đủ.");
    if (receive && !confirm(`Hoàn thành nhập hàng? Tồn kho sẽ tăng và giá vốn được tính lại.${paid < total ? ` Ghi nợ nhà cung cấp ${money(total - paid)}.` : ""}`)) return;
    setSaving(true);
    setError("");
    const failure = await postPurchase({ action: "save", id: row?.id || null, supplierId: supplierId || null, items: lines.map((line) => ({ ...line, batchCode: line.batchCode?.trim() || null, expiryDate: line.expiryDate || null })), discount, shippingFee, expectedAt: expectedAt || null, note: note.trim() || null, receive: receive ? { paidAmount: paid, fund } : null });
    setSaving(false);
    if (failure) return setError(failure);
    onClose();
    router.refresh();
  }

  return (
    <ModalShell
      title={row ? `Sửa đơn nhập ${row.code}` : "Tạo đơn nhập"}
      onClose={onClose}
      width="max-w-6xl"
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button variant="outline" onClick={() => void save(false)} disabled={saving}>Lưu đặt hàng</Button><Button onClick={() => void save(true)} disabled={saving}>{saving ? "Đang lưu..." : "Hoàn thành nhập"}</Button></>}
    >
      <div className="grid gap-4 text-sm lg:grid-cols-[1fr_300px]">
        <div className="grid content-start gap-3">
          <label className="relative block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Thêm hàng nhập</span>
            <input className={`${inputClass} w-full`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm theo tên hoặc mã hàng" aria-label="Thêm hàng nhập" />
            {matches.length ? (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
                {matches.map((product) => (
                  <li key={product.id}>
                    <button type="button" onClick={() => { setLines((current) => [...current, { productId: product.id, quantity: 1, costPrice: product.costPrice }]); setSearch(""); }} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50">
                      <span>{product.name} <span className="text-xs text-slate-500">{product.sku}</span></span>
                      <span className="text-slate-500">Tồn {product.stock} · Vốn {money(product.costPrice)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </label>
          <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[640px] text-left">
              <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Mã hàng</th><th className="px-3 py-2">Tên hàng</th><th className="px-3 py-2 text-right">Số lượng</th><th className="px-3 py-2 text-right">Đơn giá</th><th className="px-3 py-2 text-right">Thành tiền</th><th className="w-10" /></tr></thead>
              <tbody>
                {lines.map((line, index) => {
                  const product = productById.get(line.productId);
                  return (
                    <tr key={`${line.productId}-${index}`} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-mono text-xs">{product?.sku || "-"}</td>
                      <td className="px-3 py-2">
                        {product?.name || "Hàng đã ngừng"}
                        {product?.trackExpiry ? (
                          <div className="mt-1 flex gap-2">
                            <input aria-label={`Số lô ${product.name}`} placeholder="Số lô" className={`${inputClass} w-28`} value={line.batchCode || ""} onChange={(event) => update(index, { batchCode: event.target.value })} />
                            <input aria-label={`Hạn sử dụng ${product.name}`} type="date" className={`${inputClass} w-36`} value={line.expiryDate || ""} onChange={(event) => update(index, { expiryDate: event.target.value })} />
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right"><input aria-label={`Số lượng ${product?.name || ""}`} className={`${inputClass} ml-auto w-20 text-right`} inputMode="numeric" value={line.quantity} onChange={(event) => update(index, { quantity: moneyInput(event.target.value) })} />{product?.soldByWeight ? <span className="ml-1 text-xs text-slate-500">gram</span> : null}</td>
                      <td className="px-3 py-2 text-right"><input aria-label={`Đơn giá ${product?.name || ""}`} className={`${inputClass} ml-auto w-28 text-right`} inputMode="numeric" value={product?.soldByWeight ? perKg(line.costPrice) : line.costPrice} onChange={(event) => update(index, { costPrice: product?.soldByWeight ? perGram(moneyInput(event.target.value)) : moneyInput(event.target.value) })} />{product?.soldByWeight ? <span className="ml-1 text-xs text-slate-500">/kg</span> : null}</td>
                      <td className="px-3 py-2 text-right font-semibold">{money(Math.round(line.quantity * line.costPrice))}</td>
                      <td className="px-2 py-2"><button type="button" aria-label={`Bỏ ${product?.name || ""}`} onClick={() => setLines((current) => current.filter((_, at) => at !== index))} className="grid size-8 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!lines.length ? <p className="px-3 py-6 text-center text-slate-500">Chưa có hàng trong phiếu. Tìm hàng ở ô phía trên.</p> : null}
          </div>
        </div>
        <div className="grid content-start gap-3 rounded-lg bg-slate-50 p-3">
          <Field label="Nhà cung cấp"><select className={inputClass} value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">Chưa chọn</option>{suppliers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          <Field label="Ngày dự kiến nhận"><input className={inputClass} type="date" value={expectedAt} onChange={(event) => setExpectedAt(event.target.value)} /></Field>
          <SummaryRow label={`Tổng tiền hàng (${lines.reduce((sum, line) => sum + line.quantity, 0)})`} value={money(subtotal)} />
          <label className="flex items-center justify-between gap-2"><span>Giảm giá</span><input aria-label="Giảm giá" className={`${inputClass} w-32 text-right`} inputMode="numeric" value={discount} onChange={(event) => setDiscount(moneyInput(event.target.value))} /></label>
          <label className="flex items-center justify-between gap-2"><span>Chi phí nhập hàng</span><input aria-label="Chi phí nhập hàng" className={`${inputClass} w-32 text-right`} inputMode="numeric" value={shippingFee} onChange={(event) => setShippingFee(moneyInput(event.target.value))} /></label>
          <SummaryRow label="Cần trả nhà cung cấp" value={money(total)} strong />
          <label className="flex items-center justify-between gap-2"><span>Tiền trả khi hoàn thành</span><input aria-label="Tiền trả nhà cung cấp" className={`${inputClass} w-32 text-right`} inputMode="numeric" value={paid} onChange={(event) => setPaidAmount(moneyInput(event.target.value))} /></label>
          <label className="flex items-center justify-between gap-2"><span>Trả từ quỹ</span><select className={`${inputClass} w-32`} value={fund} onChange={(event) => setFund(event.target.value)}><option value="CASH">Tiền mặt</option><option value="BANK">Ngân hàng</option></select></label>
          {paid < total ? <p className="text-xs font-semibold text-amber-700">Tính vào công nợ nhà cung cấp: {money(total - paid)}</p> : null}
          <Field label="Ghi chú"><textarea className={textareaClass} rows={2} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} /></Field>
          <p className="text-xs text-slate-500">Giảm giá và chi phí nhập được phân bổ theo giá trị từng dòng để tính giá vốn bình quân khi nhận hàng.</p>
          {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
        </div>
      </div>
    </ModalShell>
  );
}

function ReceiveDialog({ row, onClose }: { row: PurchaseRow; onClose: () => void }) {
  const router = useRouter();
  const [paid, setPaid] = useState(row.total);
  const [fund, setFund] = useState("CASH");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function receive() {
    if (saving) return;
    if (paid > row.total) return setError("Tiền trả không được lớn hơn tổng phiếu nhập.");
    if (paid < row.total && !row.supplierId) return setError("Đơn chưa có nhà cung cấp nên cần trả đủ. Sửa đơn để chọn nhà cung cấp nếu muốn ghi nợ.");
    setSaving(true);
    setError("");
    const failure = await postPurchase({ action: "receive", id: row.id, payment: { paidAmount: paid, fund } });
    setSaving(false);
    if (failure) return setError(failure);
    onClose();
    router.refresh();
  }
  return (
    <ModalShell title={`Nhận hàng ${row.code}`} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void receive()} disabled={saving}>{saving ? "Đang lưu..." : "Nhận hàng"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <SummaryRow label="Cần trả nhà cung cấp" value={money(row.total)} strong />
        <label className="flex items-center justify-between gap-2"><span>Tiền trả nhà cung cấp</span><input aria-label="Tiền trả nhà cung cấp" className={`${inputClass} w-40 text-right`} inputMode="numeric" value={paid} onChange={(event) => setPaid(moneyInput(event.target.value))} /></label>
        <label className="flex items-center justify-between gap-2"><span>Trả từ quỹ</span><select className={`${inputClass} w-40`} value={fund} onChange={(event) => setFund(event.target.value)}><option value="CASH">Tiền mặt</option><option value="BANK">Ngân hàng</option></select></label>
        {paid < row.total ? <p className="text-xs font-semibold text-amber-700">Tính vào công nợ {row.supplier}: {money(row.total - paid)}</p> : null}
        <p className="text-slate-600">Nhận hàng sẽ cộng tồn kho của chi nhánh trên phiếu và tính lại giá vốn bình quân.</p>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex items-center justify-between gap-2"><span>{label}</span><span className={strong ? "text-base font-bold text-slate-950" : "font-semibold"}>{value}</span></div>;
}

function PurchaseDetail({ row, sessionToken, onClose, onEdit, onReceive }: { row: PurchaseRow; sessionToken: string; onClose: () => void; onEdit: () => void; onReceive: () => void }) {
  return (
    <ModalShell title={`Đơn nhập ${row.code}`} onClose={onClose} width="max-w-4xl">
      <div className="grid gap-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Info label="Nhà cung cấp" value={row.supplier || "-"} />
          <Info label="Trạng thái" value={viStatus(row.status)} />
          <Info label="Tổng tiền hàng" value={money(row.subtotal)} />
          <Info label="Giảm giá / Chi phí nhập" value={`${money(row.discount)} / ${money(row.shippingFee)}`} />
          <Info label="Cần trả nhà cung cấp" value={money(row.total)} />
          <Info label="Đã trả khi nhận / Còn nợ" value={row.status === "RECEIVED" ? `${money(row.paidAmount)} / ${money(row.debtRemaining)}` : "-"} />
          <Info label="Dự kiến nhận" value={row.expectedAt ? dateText(row.expectedAt) : "-"} />
          <Info label="Ngày nhận" value={row.receivedAt ? dateText(row.receivedAt) : "-"} />
          <Info label="Ghi chú" value={row.note || "-"} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="text-sm text-slate-700">
            <strong className="block text-slate-950">{row.status === "ORDERED" ? "Sẵn sàng nhận hàng" : viStatus(row.status)}</strong>
            <span>{row.status === "ORDERED" ? "Nhận hàng sẽ cộng tồn kho, tính lại giá vốn bình quân và ghi công nợ phần chưa trả." : "Đơn này không còn thao tác nhận hàng trực tiếp."}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={printHref("PURCHASE", row.id)} target="_blank" rel="noopener">In phiếu</a>
            {row.supplierId ? <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={`/admin/suppliers?search=${encodeURIComponent(row.supplier)}`}>Mở nhà cung cấp</a> : null}
            <PurchaseActions row={row} sessionToken={sessionToken} onEdit={onEdit} onReceive={onReceive} />
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Sản phẩm</th>
                <th className="px-4 py-3 font-semibold">SKU</th>
                <th className="px-4 py-3 text-right font-semibold">Số lượng</th>
                <th className="px-4 py-3 text-right font-semibold">Giá nhập</th>
                <th className="px-4 py-3 text-right font-semibold">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {row.items.map((item) => {
                const lookup = item.sku || item.productName;
                return (
                  <tr key={`${row.id}-${item.productId}`} className="border-t border-slate-100">
                    <td className="px-4 py-3">
                      <strong>{item.productName}</strong>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a className="text-xs font-semibold text-emerald-700 hover:underline" href={`/admin/products?search=${encodeURIComponent(lookup)}`}>Mở sản phẩm</a>
                        <a className="text-xs font-semibold text-emerald-700 hover:underline" href={`/admin/inventory?search=${encodeURIComponent(lookup)}`}>Mở tồn kho</a>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.sku || "-"}</td>
                    <td className="px-4 py-3 text-right">{item.quantity}</td>
                    <td className="px-4 py-3 text-right">{money(item.costPrice)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{money(item.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </ModalShell>
  );
}

function PurchaseActions({ row, sessionToken, onEdit, onReceive }: { row: PurchaseRow; sessionToken: string; onEdit: () => void; onReceive: () => void }) {
  if (["RECEIVED", "CANCELLED"].includes(row.status)) return <span className="block text-right text-sm text-slate-400">-</span>;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={onEdit}><Pencil className="mr-1 size-4" />Sửa</Button>
      <button className="inline-flex min-h-10 items-center justify-center rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50" type="button" onClick={onReceive}>Nhận hàng</button>
      <form action="/api/admin/purchases/status" method="post" onSubmit={(event) => { if (!confirm("Hủy đơn nhập này?")) event.preventDefault(); }}>
        <input type="hidden" name="sessionToken" value={sessionToken} />
        <input type="hidden" name="id" value={row.id} />
        <input type="hidden" name="status" value="CANCELLED" />
        <button className="inline-flex min-h-10 items-center justify-center rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50" type="submit">Hủy</button>
      </form>
    </div>
  );
}

function purchaseExportHref(query: string, status: string) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("search", query.trim());
  if (status) params.set("status", status);
  const suffix = params.toString();
  return `/api/admin/purchases/export${suffix ? `?${suffix}` : ""}`;
}

function Info({ label, value, wide }: { label: string; value: string | number; wide?: boolean }) {
  return <div className={`rounded-lg bg-slate-50 p-3 ${wide ? "md:col-span-2" : ""}`}><span className="text-xs font-semibold text-slate-500">{label}</span><strong className="mt-1 block text-sm text-slate-900">{value}</strong></div>;
}

function SortableTh({ label, active, direction, onClick }: { label: string; active: boolean; direction: "asc" | "desc"; onClick: () => void }) {
  return <th className="px-4 py-3"><button className="inline-flex items-center gap-1 font-semibold" onClick={onClick}>{label}{active ? direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}</button></th>;
}

function toggleSort(nextKey: SortKey, sortKey: SortKey, sortDirection: "asc" | "desc", setSortKey: (key: SortKey) => void, setSortDirection: (direction: "asc" | "desc") => void, resetPage: () => void) {
  resetPage();
  if (nextKey === sortKey) setSortDirection(sortDirection === "asc" ? "desc" : "asc");
  else {
    setSortKey(nextKey);
    setSortDirection(["total", "expectedAt", "receivedAt"].includes(nextKey) ? "desc" : "asc");
  }
}

function comparePurchases(left: PurchaseRow, right: PurchaseRow, key: SortKey, direction: "asc" | "desc") {
  const modifier = direction === "asc" ? 1 : -1;
  if (key === "total") return (left.total - right.total) * modifier;
  if (key === "expectedAt" || key === "receivedAt") return ((left[key] ? new Date(left[key]).getTime() : 0) - (right[key] ? new Date(right[key]).getTime() : 0)) * modifier;
  return String(left[key] || "").localeCompare(String(right[key] || ""), "vi") * modifier;
}

function statusTone(status: string): Tone {
  return ({ DRAFT: "slate", ORDERED: "amber", RECEIVED: "emerald", CANCELLED: "red" } as Record<string, Tone>)[status] || "slate";
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value || 0);
}

function dateText(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short" }).format(new Date(value));
}

function viStatus(status: string) {
  return ({ DRAFT: "Nháp", ORDERED: "Đã đặt", RECEIVED: "Đã nhận", CANCELLED: "Đã hủy" } as Record<string, string>)[status] || status;
}
