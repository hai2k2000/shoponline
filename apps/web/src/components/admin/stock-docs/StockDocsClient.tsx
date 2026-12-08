"use client";

import { printHref } from "@/lib/print-templates";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, Pagination, SearchField, SelectField, StatCard, StatusBadge, textareaClass, type Tone } from "@/components/admin/ui";

type DocType = "STOCKTAKE" | "WRITE_OFF" | "SUPPLIER_RETURN" | "INTERNAL_USE";
type ProductOption = { id: string; name: string; sku: string; category: string; costPrice: number; stock: number; reserved: number };
type SupplierOption = { id: string; name: string };
type PurchaseOption = { id: string; code: string; supplierId: string | null; items: Array<{ productId: string; quantity: number; costPrice: number }> };
type DocItem = { productId: string; productName: string; sku: string | null; systemQuantity: number; actualQuantity: number | null; quantity: number; unitCost: number; total: number };
export type StockDocRow = {
  id: string;
  code: string;
  status: string;
  supplierId: string | null;
  supplier: string | null;
  purchaseOrderId: string | null;
  purchaseCode: string | null;
  reason: string | null;
  note: string | null;
  totalQuantity: number;
  totalValue: number;
  refundAmount: number;
  createdBy: string;
  createdAt: string;
  completedAt: string | null;
  items: DocItem[];
};
type Line = { productId: string; value: number; unitCost: number };
type ModalState = { mode: "edit"; row: StockDocRow | null } | { mode: "detail"; row: StockDocRow } | null;

const pageSize = 15;
const reasonOptions: Partial<Record<DocType, string[]>> = {
  WRITE_OFF: ["Hàng hỏng", "Hết hạn sử dụng", "Mất mát", "Khác"],
  INTERNAL_USE: ["Dùng cho cửa hàng", "Pha chế, thử món", "Quà tặng, hàng mẫu", "Đào tạo nhân viên", "Khác"],
};

const config: Record<DocType, { title: string; eyebrow: string; description: string; createLabel: string; entity: string; qtyLabel: string; valueLabel: string }> = {
  STOCKTAKE: {
    title: "Phiếu kiểm kho",
    eyebrow: "Admin / Kho hàng / Kiểm kho",
    description: "Đếm tồn thực tế, lưu tạm khi đang kiểm và hoàn thành để cân bằng kho về số thực tế.",
    createLabel: "Kiểm kho",
    entity: "phiếu kiểm",
    qtyLabel: "SL lệch",
    valueLabel: "Giá trị lệch",
  },
  WRITE_OFF: {
    title: "Phiếu xuất hủy",
    eyebrow: "Admin / Kho hàng / Xuất hủy",
    description: "Xuất bỏ hàng hỏng, hết hạn hoặc mất mát. Hoàn thành phiếu sẽ trừ tồn kho theo giá vốn.",
    createLabel: "Xuất hủy",
    entity: "phiếu xuất hủy",
    qtyLabel: "SL hủy",
    valueLabel: "Giá trị hủy",
  },
  INTERNAL_USE: {
    title: "Xuất dùng nội bộ",
    eyebrow: "Admin / Kho hàng / Xuất dùng nội bộ",
    description: "Ghi nhận hàng lấy ra dùng cho cửa hàng như pha chế thử, quà tặng, hàng mẫu. Hoàn thành phiếu sẽ trừ tồn kho theo giá vốn.",
    createLabel: "Xuất dùng nội bộ",
    entity: "phiếu xuất dùng",
    qtyLabel: "SL xuất",
    valueLabel: "Giá trị xuất",
  },
  SUPPLIER_RETURN: {
    title: "Phiếu trả hàng nhập",
    eyebrow: "Admin / Kho hàng / Trả hàng nhập",
    description: "Trả lại hàng cho nhà cung cấp. Hoàn thành phiếu sẽ trừ tồn kho và ghi nhận tiền nhà cung cấp hoàn lại.",
    createLabel: "Trả hàng nhập",
    entity: "phiếu trả hàng",
    qtyLabel: "SL trả",
    valueLabel: "Giá trị trả",
  },
};

export function StockDocsClient({
  type,
  rows,
  products,
  suppliers,
  purchases,
  canWrite,
  initialQuery = "",
}: {
  type: DocType;
  rows: StockDocRow[];
  products: ProductOption[];
  suppliers: SupplierOption[];
  purchases: PurchaseOption[];
  canWrite: boolean;
  initialQuery?: string;
}) {
  const cfg = config[type];
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalState>(null);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter((row) => {
      const values = [row.code, row.supplier || "", row.reason || "", row.note || "", row.purchaseCode || "", ...row.items.flatMap((item) => [item.productName, item.sku || ""])];
      return (!term || values.some((value) => value.toLowerCase().includes(term))) && (!status || row.status === status);
    });
  }, [query, rows, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const drafts = rows.filter((row) => row.status === "DRAFT").length;
  const completed = rows.filter((row) => row.status === "COMPLETED");
  const completedValue = completed.reduce((sum, row) => sum + row.totalValue, 0);

  return (
    <AdminPage>
      <PageHeader
        eyebrow={cfg.eyebrow}
        title={cfg.title}
        description={cfg.description}
        action={canWrite ? <Button onClick={() => setModal({ mode: "edit", row: null })}><Plus className="mr-2 size-4" />{cfg.createLabel}</Button> : null}
      />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`Tổng ${cfg.entity}`} value={rows.length} hint={`${filtered.length} đang hiển thị`} />
        <StatCard label="Phiếu tạm" value={drafts} tone={drafts ? "amber" : "slate"} hint="Chưa ảnh hưởng tồn kho" />
        <StatCard label="Đã hoàn thành" value={completed.length} tone="emerald" hint="Đã cập nhật tồn kho" />
        <StatCard
          label={type === "SUPPLIER_RETURN" ? "NCC đã hoàn" : cfg.valueLabel}
          value={money(type === "SUPPLIER_RETURN" ? completed.reduce((sum, row) => sum + row.refundAmount, 0) : completedValue)}
          tone={completedValue ? "blue" : "slate"}
          hint="Các phiếu đã hoàn thành"
        />
      </section>

      <FilterBar resultText={`${filtered.length} / ${rows.length} phiếu`}>
        <SearchField value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder={type === "SUPPLIER_RETURN" ? "Mã phiếu, nhà cung cấp, hàng hóa" : "Mã phiếu, hàng hóa, ghi chú"} />
        <SelectField label="Trạng thái" value={status} onChange={(value) => { setStatus(value); setPage(1); }}>
          <option value="">Tất cả</option>
          <option value="DRAFT">Phiếu tạm</option>
          <option value="COMPLETED">{type === "STOCKTAKE" ? "Đã cân bằng kho" : "Hoàn thành"}</option>
          <option value="CANCELLED">Đã hủy</option>
        </SelectField>
      </FilterBar>

      <DataPanel>
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã phiếu</th>
              <th className="px-4 py-3 font-semibold">Thời gian</th>
              {type === "SUPPLIER_RETURN" ? <th className="px-4 py-3 font-semibold">Nhà cung cấp</th> : null}
              {reasonOptions[type] ? <th className="px-4 py-3 font-semibold">Lý do</th> : null}
              <th className="px-4 py-3 font-semibold">Hàng hóa</th>
              <th className="px-4 py-3 text-right font-semibold">{cfg.qtyLabel}</th>
              <th className="px-4 py-3 text-right font-semibold">{type === "SUPPLIER_RETURN" ? "NCC cần trả" : cfg.valueLabel}</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="cursor-pointer border-t border-slate-100 align-top hover:bg-slate-50/70" onClick={() => setModal({ mode: "detail", row })}>
                <td className="px-4 py-3"><strong>{row.code}</strong><p className="mt-1 text-xs text-slate-500">{row.createdBy}</p></td>
                <td className="px-4 py-3">{dateTime(row.completedAt || row.createdAt)}</td>
                {type === "SUPPLIER_RETURN" ? <td className="px-4 py-3">{row.supplier || "-"}{row.purchaseCode ? <p className="mt-1 text-xs text-slate-500">Đơn nhập {row.purchaseCode}</p> : null}</td> : null}
                {reasonOptions[type] ? <td className="px-4 py-3">{row.reason || "-"}</td> : null}
                <td className="px-4 py-3">
                  {row.items.slice(0, 2).map((item) => <span key={item.productId} className="block">{item.productName}</span>)}
                  {row.items.length > 2 ? <span className="text-xs text-slate-500">+{row.items.length - 2} hàng khác</span> : null}
                </td>
                <td className={`px-4 py-3 text-right font-semibold ${type === "STOCKTAKE" ? diffClass(row.totalQuantity) : ""}`}>{type === "STOCKTAKE" ? signed(row.totalQuantity) : row.totalQuantity}</td>
                <td className="px-4 py-3 text-right font-semibold">{type === "SUPPLIER_RETURN" ? money(row.refundAmount) : type === "STOCKTAKE" ? signedMoney(row.totalValue) : money(row.totalValue)}</td>
                <td className="px-4 py-3"><StatusBadge tone={statusTone(row.status)}>{statusLabel(type, row.status)}</StatusBadge></td>
                <td className="px-4 py-3 text-right"><Button variant="outline" onClick={() => setModal({ mode: "detail", row })}>Xem</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title={`Chưa có ${cfg.entity} phù hợp`} description={`Thử đổi bộ lọc hoặc bấm "${cfg.createLabel}" để tạo phiếu mới.`} /> : null}
        <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>

      {modal?.mode === "edit" ? <DocEditor type={type} row={modal.row} products={products} suppliers={suppliers} purchases={purchases} onClose={() => setModal(null)} /> : null}
      {modal?.mode === "detail" ? <DocDetail type={type} row={modal.row} canWrite={canWrite} onEdit={() => setModal({ mode: "edit", row: modal.row })} onClose={() => setModal(null)} /> : null}
    </AdminPage>
  );
}

async function postDoc(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/stock-docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Không thể lưu phiếu.");
}

function DocEditor({ type, row, products, suppliers, purchases, onClose }: { type: DocType; row: StockDocRow | null; products: ProductOption[]; suppliers: SupplierOption[]; purchases: PurchaseOption[]; onClose: () => void }) {
  const router = useRouter();
  const cfg = config[type];
  const productMap = useMemo(() => new Map(products.map((item) => [item.id, item])), [products]);
  const [lines, setLines] = useState<Line[]>(() =>
    (row?.items || []).map((item) => ({ productId: item.productId, value: type === "STOCKTAKE" ? item.actualQuantity ?? 0 : item.quantity, unitCost: item.unitCost })),
  );
  const [search, setSearch] = useState("");
  const [supplierId, setSupplierId] = useState(row?.supplierId || "");
  const [purchaseOrderId, setPurchaseOrderId] = useState(row?.purchaseOrderId || "");
  const [reason, setReason] = useState(row?.reason || reasonOptions[type]?.[0] || "");
  const [note, setNote] = useState(row?.note || "");
  const [refundInput, setRefundInput] = useState<string>(row && type === "SUPPLIER_RETURN" ? String(row.refundAmount) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return products.filter((item) => item.name.toLowerCase().includes(term) || item.sku.toLowerCase().includes(term)).slice(0, 8);
  }, [products, search]);

  const supplierPurchases = purchases.filter((item) => !supplierId || item.supplierId === supplierId);

  function addProduct(product: ProductOption) {
    setError("");
    setSearch("");
    if (lines.some((line) => line.productId === product.id)) {
      if (type !== "STOCKTAKE") setLines(lines.map((line) => (line.productId === product.id ? { ...line, value: line.value + 1 } : line)));
      return;
    }
    if (type !== "STOCKTAKE" && product.stock - product.reserved < 1) {
      setError(`${product.name} không còn tồn khả dụng.`);
      return;
    }
    setLines([...lines, { productId: product.id, value: type === "STOCKTAKE" ? product.stock : 1, unitCost: product.costPrice }]);
  }

  function addAllProducts() {
    const existing = new Set(lines.map((line) => line.productId));
    setLines([...lines, ...products.filter((item) => !existing.has(item.id)).map((item) => ({ productId: item.id, value: item.stock, unitCost: item.costPrice }))]);
  }

  function loadPurchase(id: string) {
    setPurchaseOrderId(id);
    const purchase = purchases.find((item) => item.id === id);
    if (!purchase) return;
    if (purchase.supplierId) setSupplierId(purchase.supplierId);
    setLines(purchase.items.filter((item) => productMap.has(item.productId)).map((item) => ({ productId: item.productId, value: item.quantity, unitCost: item.costPrice })));
  }

  function updateLine(productId: string, patch: Partial<Line>) {
    setLines(lines.map((line) => (line.productId === productId ? { ...line, ...patch } : line)));
  }

  const computed = lines.map((line) => {
    const product = productMap.get(line.productId);
    const stock = product?.stock || 0;
    const quantity = type === "STOCKTAKE" ? line.value - stock : line.value;
    return { line, product, stock, quantity, total: quantity * line.unitCost };
  });
  const totalQuantity = computed.reduce((sum, item) => sum + item.quantity, 0);
  const totalValue = computed.reduce((sum, item) => sum + item.total, 0);
  const increase = computed.filter((item) => item.quantity > 0).reduce((sum, item) => sum + item.quantity, 0);
  const decrease = computed.filter((item) => item.quantity < 0).reduce((sum, item) => sum + item.quantity, 0);
  const refundAmount = refundInput === "" ? totalValue : Math.max(0, Number(refundInput) || 0);

  async function save(complete: boolean) {
    setError("");
    if (!lines.length) return setError("Thêm ít nhất một hàng hóa vào phiếu.");
    if (type === "SUPPLIER_RETURN" && !supplierId) return setError("Chọn nhà cung cấp nhận hàng trả.");
    if (type !== "STOCKTAKE") {
      const over = computed.find((item) => item.product && item.quantity > item.product.stock - item.product.reserved);
      if (over && complete) return setError(`${over.product?.name} chỉ còn ${(over.product?.stock || 0) - (over.product?.reserved || 0)} tồn khả dụng.`);
    }
    if (complete && !confirm(type === "STOCKTAKE" ? "Hoàn thành phiếu kiểm sẽ cân bằng tồn kho về số thực tế. Tiếp tục?" : "Hoàn thành phiếu sẽ trừ tồn kho. Tiếp tục?")) return;
    setBusy(true);
    try {
      await postDoc({
        action: "save",
        id: row?.id || null,
        type,
        supplierId: supplierId || null,
        purchaseOrderId: purchaseOrderId || null,
        reason: reason || null,
        note: note || null,
        refundAmount: type === "SUPPLIER_RETURN" ? refundAmount : null,
        complete,
        items: lines.map((line) =>
          type === "STOCKTAKE" ? { productId: line.productId, actualQuantity: line.value } : { productId: line.productId, quantity: line.value, unitCost: type === "SUPPLIER_RETURN" ? line.unitCost : null },
        ),
      });
      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể lưu phiếu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title={row ? `Sửa ${cfg.entity} ${row.code}` : `Tạo ${cfg.entity}`}
      onClose={onClose}
      width="max-w-6xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Đóng</Button>
          <Button variant="outline" disabled={busy} onClick={() => save(false)}>Lưu tạm</Button>
          <Button disabled={busy} onClick={() => save(true)}>{type === "STOCKTAKE" ? "Hoàn thành (cân bằng kho)" : "Hoàn thành"}</Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="grid content-start gap-3">
          <div className="flex flex-wrap items-start gap-2">
            <div className="relative min-w-72 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                className={`${inputClass} w-full pl-9`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  const exact = products.find((item) => item.sku.toLowerCase() === search.trim().toLowerCase());
                  const pick = exact || matches[0];
                  if (pick) addProduct(pick);
                }}
                placeholder="Tìm hàng hóa theo tên hoặc mã (Enter để thêm)"
                aria-label="Tìm hàng hóa"
              />
              {matches.length ? (
                <div className="absolute left-0 right-0 top-11 z-10 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  {matches.map((item) => (
                    <button key={item.id} type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => addProduct(item)}>
                      <span><strong className="block">{item.name}</strong><span className="text-xs text-slate-500">{item.sku}</span></span>
                      <span className="text-xs text-slate-500">Tồn {item.stock}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            {type === "STOCKTAKE" ? <Button variant="outline" onClick={addAllProducts}>Thêm tất cả hàng hóa</Button> : null}
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Hàng hóa</th>
                  <th className="px-3 py-2 text-right font-semibold">Tồn kho</th>
                  <th className="px-3 py-2 text-right font-semibold">{type === "STOCKTAKE" ? "Thực tế" : cfg.qtyLabel}</th>
                  {type === "STOCKTAKE" ? <th className="px-3 py-2 text-right font-semibold">SL lệch</th> : null}
                  <th className="px-3 py-2 text-right font-semibold">{type === "SUPPLIER_RETURN" ? "Giá trả" : "Giá vốn"}</th>
                  <th className="px-3 py-2 text-right font-semibold">{type === "STOCKTAKE" ? "Giá trị lệch" : "Thành tiền"}</th>
                  <th className="px-3 py-2"><span className="sr-only">Xóa</span></th>
                </tr>
              </thead>
              <tbody>
                {computed.map(({ line, product, stock, quantity, total }) => (
                  <tr key={line.productId} className="border-t border-slate-100">
                    <td className="px-3 py-2"><strong className="block">{product?.name || "Hàng đã ngừng kinh doanh"}</strong><span className="font-mono text-xs text-slate-500">{product?.sku}</span></td>
                    <td className="px-3 py-2 text-right">{stock}</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        className={`${inputClass} h-9 w-24 text-right`}
                        type="number"
                        min={type === "STOCKTAKE" ? 0 : 1}
                        value={line.value}
                        onChange={(event) => updateLine(line.productId, { value: Math.max(type === "STOCKTAKE" ? 0 : 1, Math.floor(Number(event.target.value) || 0)) })}
                        aria-label={`Số lượng ${product?.name || ""}`}
                      />
                    </td>
                    {type === "STOCKTAKE" ? <td className={`px-3 py-2 text-right font-semibold ${diffClass(quantity)}`}>{signed(quantity)}</td> : null}
                    <td className="px-3 py-2 text-right">
                      {type === "SUPPLIER_RETURN" ? (
                        <input className={`${inputClass} h-9 w-28 text-right`} type="number" min={0} value={line.unitCost} onChange={(event) => updateLine(line.productId, { unitCost: Math.max(0, Number(event.target.value) || 0) })} aria-label="Giá trả" />
                      ) : money(line.unitCost)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold">{type === "STOCKTAKE" ? signedMoney(total) : money(total)}</td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" className="inline-flex size-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setLines(lines.filter((item) => item.productId !== line.productId))} aria-label="Xóa dòng">
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!lines.length ? <p className="px-4 py-8 text-center text-sm text-slate-500">Tìm và thêm hàng hóa vào phiếu.</p> : null}
          </div>
        </div>

        <aside className="grid content-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          {type === "SUPPLIER_RETURN" ? (
            <>
              <Field label="Nhà cung cấp">
                <select className={inputClass} value={supplierId} onChange={(event) => { setSupplierId(event.target.value); setPurchaseOrderId(""); }}>
                  <option value="">Chọn nhà cung cấp</option>
                  {suppliers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
              <Field label="Theo đơn nhập (không bắt buộc)">
                <select className={inputClass} value={purchaseOrderId} onChange={(event) => loadPurchase(event.target.value)}>
                  <option value="">Trả nhanh, không theo đơn</option>
                  {supplierPurchases.map((item) => <option key={item.id} value={item.id}>{item.code}</option>)}
                </select>
              </Field>
            </>
          ) : null}
          {reasonOptions[type] ? (
            <Field label={type === "WRITE_OFF" ? "Lý do hủy" : "Mục đích sử dụng"}>
              <select className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)}>
                {reasonOptions[type]!.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          ) : null}

          {type === "STOCKTAKE" ? (
            <div className="grid gap-1">
              <Summary label="Tổng thực tế" value={computed.reduce((sum, item) => sum + item.line.value, 0)} />
              <Summary label="Lệch tăng" value={signed(increase)} className="text-emerald-700" />
              <Summary label="Lệch giảm" value={signed(decrease)} className="text-red-600" />
              <Summary label="Tổng chênh lệch" value={signed(totalQuantity)} strong />
              <Summary label="Giá trị lệch" value={signedMoney(totalValue)} strong />
            </div>
          ) : (
            <div className="grid gap-1">
              <Summary label={`Tổng ${cfg.qtyLabel}`} value={totalQuantity} />
              <Summary label={type === "SUPPLIER_RETURN" ? "Tổng tiền hàng trả" : cfg.valueLabel} value={money(totalValue)} strong />
            </div>
          )}

          {type === "SUPPLIER_RETURN" ? (
            <Field label="NCC cần trả lại">
              <input className={`${inputClass} text-right`} type="number" min={0} value={refundInput === "" ? totalValue : refundInput} onChange={(event) => setRefundInput(event.target.value)} />
            </Field>
          ) : null}

          <Field label="Ghi chú"><textarea className={textareaClass} rows={3} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
          {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700" role="alert">{error}</p> : null}
          <p className="text-xs text-slate-500">Lưu tạm chưa thay đổi tồn kho. {type === "STOCKTAKE" ? "Khi hoàn thành, tồn kho được tính lại theo số lượng hiện tại." : "Chỉ trừ được phần tồn khả dụng (không tính hàng đang giữ cho đơn)."}</p>
        </aside>
      </div>
    </ModalShell>
  );
}

function DocDetail({ type, row, canWrite, onEdit, onClose }: { type: DocType; row: StockDocRow; canWrite: boolean; onEdit: () => void; onClose: () => void }) {
  const router = useRouter();
  const cfg = config[type];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: "complete" | "cancel") {
    const question = action === "complete"
      ? type === "STOCKTAKE" ? "Cân bằng kho theo phiếu kiểm này?" : "Hoàn thành phiếu và trừ tồn kho?"
      : row.status === "COMPLETED" ? "Hủy phiếu sẽ nhập lại số hàng đã trừ vào kho. Tiếp tục?" : "Hủy phiếu tạm này?";
    if (!confirm(question)) return;
    setBusy(true);
    setError("");
    try {
      await postDoc({ action, id: row.id });
      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể cập nhật phiếu.");
    } finally {
      setBusy(false);
    }
  }

  const canCancel = canWrite && (row.status === "DRAFT" || (row.status === "COMPLETED" && type !== "STOCKTAKE"));

  return (
    <ModalShell
      title={`${cfg.title} ${row.code}`}
      onClose={onClose}
      width="max-w-5xl"
      footer={
        <>
          <a className="inline-flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50" href={printHref("STOCK_DOC", row.id)} target="_blank" rel="noopener">In phiếu</a>
          {canWrite ? (
          <>
            {canCancel ? <Button tone="red" disabled={busy} onClick={() => run("cancel")}>Hủy phiếu</Button> : null}
            {row.status === "DRAFT" ? <Button variant="outline" disabled={busy} onClick={onEdit}>Sửa phiếu</Button> : null}
            {row.status === "DRAFT" ? <Button disabled={busy} onClick={() => run("complete")}>{type === "STOCKTAKE" ? "Cân bằng kho" : "Hoàn thành"}</Button> : null}
          </>
          ) : null}
        </>
      }
    >
      <div className="grid gap-4">
        <div className="grid gap-3 md:grid-cols-4">
          <Info label="Trạng thái" value={statusLabel(type, row.status)} />
          <Info label="Người tạo" value={row.createdBy} />
          <Info label="Ngày tạo" value={dateTime(row.createdAt)} />
          <Info label={type === "STOCKTAKE" ? "Ngày cân bằng" : "Ngày hoàn thành"} value={row.completedAt ? dateTime(row.completedAt) : "-"} />
          {type === "SUPPLIER_RETURN" ? <Info label="Nhà cung cấp" value={row.supplier || "-"} /> : null}
          {type === "SUPPLIER_RETURN" ? <Info label="Đơn nhập" value={row.purchaseCode || "Trả nhanh"} /> : null}
          {type === "SUPPLIER_RETURN" ? <Info label="NCC cần trả lại" value={money(row.refundAmount)} /> : null}
          {reasonOptions[type] ? <Info label="Lý do" value={row.reason || "-"} /> : null}
          <Info label="Ghi chú" value={row.note || "-"} />
        </div>
        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Mã hàng</th>
                <th className="px-4 py-3 font-semibold">Tên hàng</th>
                <th className="px-4 py-3 text-right font-semibold">Tồn kho</th>
                {type === "STOCKTAKE" ? <th className="px-4 py-3 text-right font-semibold">Thực tế</th> : null}
                <th className="px-4 py-3 text-right font-semibold">{cfg.qtyLabel}</th>
                <th className="px-4 py-3 text-right font-semibold">{type === "SUPPLIER_RETURN" ? "Giá trả" : "Giá vốn"}</th>
                <th className="px-4 py-3 text-right font-semibold">{type === "STOCKTAKE" ? "Giá trị lệch" : "Thành tiền"}</th>
              </tr>
            </thead>
            <tbody>
              {row.items.map((item) => (
                <tr key={item.productId} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.sku || "-"}</td>
                  <td className="px-4 py-3 font-semibold">{item.productName}</td>
                  <td className="px-4 py-3 text-right">{item.systemQuantity}</td>
                  {type === "STOCKTAKE" ? <td className="px-4 py-3 text-right">{item.actualQuantity ?? 0}</td> : null}
                  <td className={`px-4 py-3 text-right font-semibold ${type === "STOCKTAKE" ? diffClass(item.quantity) : ""}`}>{type === "STOCKTAKE" ? signed(item.quantity) : item.quantity}</td>
                  <td className="px-4 py-3 text-right">{money(item.unitCost)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{type === "STOCKTAKE" ? signedMoney(item.total) : money(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end gap-6 text-sm">
          <span>{type === "STOCKTAKE" ? "Tổng chênh lệch" : `Tổng ${cfg.qtyLabel}`}: <strong>{type === "STOCKTAKE" ? signed(row.totalQuantity) : row.totalQuantity}</strong></span>
          <span>{cfg.valueLabel}: <strong>{type === "STOCKTAKE" ? signedMoney(row.totalValue) : money(row.totalValue)}</strong></span>
        </div>
        {row.status === "DRAFT" && type === "STOCKTAKE" ? <p className="text-xs text-slate-500">Cột tồn kho của phiếu tạm là số lúc lưu; khi cân bằng, hệ thống tính lại lệch theo tồn hiện tại.</p> : null}
      </div>
    </ModalShell>
  );
}

function Summary({ label, value, strong, className = "" }: { label: string; value: string | number; strong?: boolean; className?: string }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-slate-600">{label}</span><span className={`${strong ? "text-base font-semibold text-slate-950" : "font-semibold"} ${className}`}>{value}</span></div>;
}

function Info({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs font-semibold text-slate-500">{label}</span><strong className="mt-1 block text-sm text-slate-900">{value}</strong></div>;
}

function statusTone(status: string): Tone {
  return ({ DRAFT: "amber", COMPLETED: "emerald", CANCELLED: "red" } as Record<string, Tone>)[status] || "slate";
}

function statusLabel(type: DocType, status: string) {
  if (status === "COMPLETED") return type === "STOCKTAKE" ? "Đã cân bằng kho" : "Hoàn thành";
  return ({ DRAFT: "Phiếu tạm", CANCELLED: "Đã hủy" } as Record<string, string>)[status] || status;
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
}

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

function signedMoney(value: number) {
  return value > 0 ? `+${money(value)}` : money(value);
}

function diffClass(value: number) {
  return value > 0 ? "text-emerald-700" : value < 0 ? "text-red-600" : "text-slate-500";
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}
