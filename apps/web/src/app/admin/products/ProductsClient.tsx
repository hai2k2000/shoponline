"use client";

import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Barcode, Download, FileSpreadsheet, PackagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, PageHeader, Pagination, SearchField, SelectField, StatCard, StatusBadge, textareaClass, type Tone } from "@/components/admin/ui";
import { formatGrams, perKg } from "@/lib/weight";
import { ProductGalleryPanel } from "./ProductGalleryPanel";
import { ImportProductsModal, RecipePanel, UnitsPanel, VariantsPanel, type ProductType, type UnitRow } from "./ProductExtras";

const TYPE_LABELS: Record<ProductType, string> = { GOODS: "Hàng hóa", PROCESSED: "Món chế biến", MANUFACTURED: "Hàng sản xuất", SERVICE: "Dịch vụ" };

/** Số món chế biến bán được từ tồn khả dụng của nguyên liệu. */
function recipeAvailable(row: ProductRow, byId: Map<string, ProductRow>) {
  if (!row.components.length) return 0;
  return Math.max(0, Math.min(...row.components.map((component) => {
    const item = byId.get(component.componentId);
    return item ? Math.floor((item.quantity - item.reservedQuantity) / component.quantity) : 0;
  })));
}

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  shortDescription: string | null;
  description: string | null;
  thumbnail: string | null;
  costPrice: number;
  salePrice: number;
  promotionPrice: number | null;
  minStock: number;
  maxStock: number | null;
  brandId: string | null;
  brandName: string | null;
  location: string | null;
  barcode: string | null;
  /** Khách đặt: số lượng trong các đơn đặt hàng đang mở. */
  ordered: number;
  weightGram: number | null;
  trackExpiry: boolean;
  soldByWeight: boolean;
  scaleCode: string | null;
  status: string;
  updatedAt: string;
  categoryId: string | null;
  categoryName: string | null;
  quantity: number;
  reservedQuantity: number;
  images: { id: string; imageUrl: string; sortOrder: number }[];
  metaTitle: string | null;
  metaDescription: string | null;
  tags: string | null;
  unit: string;
  units: UnitRow[];
  parentId: string | null;
  parentName: string | null;
  attributes: Record<string, string> | null;
  variantCount: number;
  productType: ProductType;
  components: Array<{ componentId: string; quantity: number }>;
};

type CategoryOption = { id: string; name: string };
type StandardAttribute = { name: string; values: string[] };
type ModalState = { mode: "create" } | { mode: "edit"; row: ProductRow } | { mode: "detail"; row: ProductRow } | { mode: "import" } | null;
type SortKey = "updatedAt" | "name" | "sku" | "salePrice" | "quantity" | "status";

const statuses = ["ACTIVE", "DRAFT", "HIDDEN", "ARCHIVED"];
const pageSize = 12;

export function ProductsClient({ rows, categories, brands = [], attributes = [], variantsEnabled = true, barcodeLabelsEnabled = true, batchesEnabled = false, weighingEnabled = false, productionsEnabled = true, sessionToken, initialQuery = "", initialCategoryId = "", initialBrandId = "" }: { rows: ProductRow[]; categories: CategoryOption[]; brands?: CategoryOption[]; attributes?: StandardAttribute[]; variantsEnabled?: boolean; barcodeLabelsEnabled?: boolean; batchesEnabled?: boolean; weighingEnabled?: boolean; productionsEnabled?: boolean; sessionToken: string; initialQuery?: string; initialCategoryId?: string; initialBrandId?: string }) {
  const [brandId, setBrandId] = useState(variantsEnabled ? initialBrandId : "");
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState("");
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [stockFilter, setStockFilter] = useState("");
  const [kind, setKind] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updatedAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalState>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows
      .filter((row) => {
        const available = row.quantity - row.reservedQuantity;
        const matchesTerm = !term || [row.name, row.sku, row.slug, row.categoryName || "", row.brandName || "", row.location || "", row.barcode || "", row.shortDescription || ""].some((value) => value.toLowerCase().includes(term));
        const matchesBrand = !brandId || row.brandId === brandId;
        const matchesStatus = !status || row.status === status;
        const matchesCategory = !categoryId || row.categoryId === categoryId;
        const matchesStock = !stockFilter || (stockFilter === "low" ? row.quantity <= row.minStock : stockFilter === "available" ? available > 0 : available <= 0);
        const matchesKind = !kind || (kind === "variants" ? Boolean(row.parentId || row.variantCount) : kind === "units" ? row.units.length > 0 : !row.parentId && !row.variantCount);
        return matchesTerm && matchesBrand && matchesStatus && matchesCategory && matchesStock && matchesKind;
      })
      .sort((left, right) => compareProducts(left, right, sortKey, sortDirection));
  }, [brandId, categoryId, kind, query, rows, sortDirection, sortKey, status, stockFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const rowById = useMemo(() => new Map(rows.map((item) => [item.id, item])), [rows]);
  const selectedRows = filtered.filter((row) => selectedIds.has(row.id));
  const selectedVisibleCount = visibleRows.filter((row) => selectedIds.has(row.id)).length;
  const allVisibleSelected = Boolean(visibleRows.length) && selectedVisibleCount === visibleRows.length;
  const activeCount = rows.filter((row) => row.status === "ACTIVE").length;
  const lowStockCount = rows.filter((row) => row.quantity <= row.minStock).length;
  const inventoryValue = rows.reduce((sum, row) => sum + row.costPrice * row.quantity, 0);
  const reservedCount = rows.reduce((sum, row) => sum + row.reservedQuantity, 0);

  function resetPage() {
    setPage(1);
  }

  function toggleRow(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleVisibleRows() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleRows.forEach((row) => next.delete(row.id));
      else visibleRows.forEach((row) => next.add(row.id));
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho và hàng hóa / Sản phẩm"
        title="Quản lý sản phẩm"
        description="Quản lý catalog, SKU, giá bán, trạng thái hiển thị và tồn kho ban đầu cho luồng bán hàng."
        action={<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setModal({ mode: "import" })}><FileSpreadsheet className="mr-2 size-4" />Import</Button><Button onClick={() => setModal({ mode: "create" })}><Plus className="mr-2 size-4" />Tạo sản phẩm</Button></div>}
      />

      {initialQuery || initialCategoryId ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Đang mở từ liên kết nhanh. Bộ lọc đã được áp dụng theo {initialQuery ? `từ khóa "${initialQuery}"` : "danh mục đã chọn"}.
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Tổng sản phẩm" value={rows.length} hint={`${activeCount} đang bán`} />
        <StatCard label="Tồn thấp" value={lowStockCount} tone={lowStockCount ? "amber" : "emerald"} hint="Số lượng <= tồn tối thiểu" />
        <StatCard label="Đang giữ hàng" value={reservedCount} tone={reservedCount ? "blue" : "slate"} hint="Reserved cho đơn chưa hoàn tất" />
        <StatCard label="Giá trị tồn kho" value={money(inventoryValue)} tone="emerald" hint="Theo giá vốn hiện tại" />
      </section>

      <FilterBar resultText={`${filtered.length} / ${rows.length} sản phẩm`}>
        <SearchField value={query} onChange={(value) => { setQuery(value); resetPage(); }} placeholder="Tên, SKU, slug, danh mục" />
        <SelectField label="Danh mục" value={categoryId} onChange={(value) => { setCategoryId(value); resetPage(); }}><option value="">Tất cả</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField>
        {variantsEnabled && brands.length ? <SelectField label="Thương hiệu" value={brandId} onChange={(value) => { setBrandId(value); resetPage(); }}><option value="">Tất cả</option>{brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField> : null}
        <SelectField label="Trạng thái" value={status} onChange={(value) => { setStatus(value); resetPage(); }}><option value="">Tất cả</option>{statuses.map((item) => <option key={item} value={item}>{viStatus(item)}</option>)}</SelectField>
        <SelectField label="Tồn kho" value={stockFilter} onChange={(value) => { setStockFilter(value); resetPage(); }}><option value="">Tất cả</option><option value="available">Còn bán được</option><option value="low">Tồn thấp</option><option value="out">Hết khả dụng</option></SelectField>
        <SelectField label="Loại hàng" value={kind} onChange={(value) => { setKind(value); resetPage(); }}><option value="">Tất cả</option><option value="single">Hàng thường</option>{variantsEnabled ? <option value="variants">Có biến thể</option> : null}<option value="units">Nhiều đơn vị tính</option></SelectField>
      </FilterBar>

      <ProductBulkBar categoryId={categoryId} filteredRows={filtered} query={query} selectedRows={selectedRows} status={status} stockFilter={stockFilter} onClear={clearSelection} barcodeLabelsEnabled={barcodeLabelsEnabled} />

      <DataPanel>
        <table className="w-full min-w-[1100px] border-collapse text-left text-sm">
          <thead className="bg-blue-50 text-blue-900">
            <tr>
              <th className="w-12 px-4 py-3">
                <input
                  aria-label="Chọn tất cả sản phẩm trên trang"
                  checked={allVisibleSelected}
                  className="size-4 rounded border-slate-300"
                  onChange={toggleVisibleRows}
                  type="checkbox"
                />
              </th>
              <SortableTh label="Sản phẩm" active={sortKey === "name"} direction={sortDirection} onClick={() => toggleSort("name", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="SKU" active={sortKey === "sku"} direction={sortDirection} onClick={() => toggleSort("sku", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <th className="px-4 py-3 font-semibold">Danh mục</th>
              <th className="px-4 py-3 font-semibold">Giá vốn</th>
              <SortableTh label="Giá bán" active={sortKey === "salePrice"} direction={sortDirection} onClick={() => toggleSort("salePrice", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="Tồn" active={sortKey === "quantity"} direction={sortDirection} onClick={() => toggleSort("quantity", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="Trạng thái" active={sortKey === "status"} direction={sortDirection} onClick={() => toggleSort("status", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <SortableTh label="Cập nhật" active={sortKey === "updatedAt"} direction={sortDirection} onClick={() => toggleSort("updatedAt", sortKey, sortDirection, setSortKey, setSortDirection, resetPage)} />
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const available = row.quantity - row.reservedQuantity;
              const stockCell = row.productType === "PROCESSED"
                ? <><StatusBadge tone={recipeAvailable(row, rowById) > 0 ? "emerald" : "red"}>Bán được {recipeAvailable(row, rowById)}</StatusBadge><p className="mt-1 text-xs text-slate-500">Theo định lượng {row.components.length} nguyên liệu</p></>
                : row.productType === "SERVICE"
                  ? <span className="text-xs text-slate-500">Không quản lý tồn</span>
                  : <><StatusBadge tone={stockTone(row)}>{row.soldByWeight ? formatGrams(available) : available} khả dụng</StatusBadge><p className="mt-1 text-xs text-slate-500">Tổng {row.quantity} · Giữ {row.reservedQuantity}{row.ordered ? ` · Khách đặt ${row.ordered}` : ""} · Min {row.minStock}</p></>;
              return (
                <tr key={row.id} className="border-t border-blue-50 align-top hover:bg-blue-50/50">
                  <td className="px-4 py-3">
                    <input
                      aria-label={`Chọn sản phẩm ${row.name}`}
                      checked={selectedIds.has(row.id)}
                      className="size-4 rounded border-slate-300"
                      onChange={() => toggleRow(row.id)}
                      type="checkbox"
                    />
                  </td>
                  <td className="px-4 py-3"><strong>{row.name}</strong><p className="mt-1 max-w-72 truncate text-xs text-slate-500">{row.shortDescription || row.slug}</p><div className="mt-1 flex flex-wrap gap-1">{row.variantCount ? <StatusBadge tone="blue">{row.variantCount} biến thể</StatusBadge> : null}{row.parentId ? <StatusBadge tone="slate">Biến thể</StatusBadge> : null}{row.units.length ? <StatusBadge tone="emerald">{[row.unit, ...row.units.map((unit) => unit.name)].join(" / ")}</StatusBadge> : null}{row.productType !== "GOODS" ? <StatusBadge tone={row.productType === "PROCESSED" ? "amber" : row.productType === "MANUFACTURED" ? "blue" : "slate"}>{TYPE_LABELS[row.productType]}</StatusBadge> : null}</div></td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.sku}</td>
                  <td className="px-4 py-3">{row.categoryName || "-"}</td>
                  <td className="px-4 py-3">{priceText(row, row.costPrice)}</td>
                  <td className="px-4 py-3"><strong>{priceText(row, row.salePrice)}</strong>{row.promotionPrice ? <p className="text-xs font-semibold text-blue-600">KM {priceText(row, row.promotionPrice)}</p> : null}</td>
                  <td className="px-4 py-3">{stockCell}</td>
                  <td className="px-4 py-3"><StatusBadge tone={statusTone(row.status)}>{viStatus(row.status)}</StatusBadge></td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">{dateText(row.updatedAt)}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap justify-end gap-2"><a className="inline-flex min-h-9 items-center rounded-lg border border-blue-200 bg-white px-3 py-2 font-semibold text-blue-700 hover:bg-blue-50" href={inventoryHref(row)}>Tồn kho</a><a className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 font-semibold text-blue-700 hover:bg-blue-50" href={purchaseHref(row)}><PackagePlus className="size-4" />Nhập</a><button className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50" onClick={() => setModal({ mode: "detail", row })}>Xem</button><button className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50" onClick={() => setModal({ mode: "edit", row })}><Pencil className="size-4" />Sửa</button>{row.status !== "ARCHIVED" ? <ArchiveButton row={row} sessionToken={sessionToken} /> : null}</div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visibleRows.length ? <EmptyState title="Không có sản phẩm phù hợp" description="Thử đổi bộ lọc, từ khóa tìm kiếm hoặc tạo sản phẩm mới." /> : null}
        <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>

      {modal?.mode === "detail" ? <ProductDetail variantsEnabled={variantsEnabled} productionsEnabled={productionsEnabled} row={rows.find((item) => item.id === modal.row.id) || modal.row} rows={rows} attributes={attributes} sessionToken={sessionToken} onClose={() => setModal(null)} /> : null}
      {modal?.mode === "import" ? <ImportProductsModal onClose={() => setModal(null)} /> : null}
      {modal?.mode === "create" || modal?.mode === "edit" ? <ProductModal modal={modal} categories={categories} brands={brands} variantsEnabled={variantsEnabled} batchesEnabled={batchesEnabled} weighingEnabled={weighingEnabled} sessionToken={sessionToken} onClose={() => setModal(null)} /> : null}
    </AdminPage>
  );
}

const LABEL_LAYOUTS = [
  { value: "A4", label: "Giấy A4 (3 cột × 10 hàng)" },
  { value: "ROLL2", label: "Cuộn 2 tem 35×22mm" },
  { value: "SINGLE", label: "Tem đơn 50×30mm" },
];

/** In tem mã vạch: số tem mặc định = tồn kho (tối thiểu 1), chọn khổ giấy rồi mở trang in. */
function LabelPrintModal({ rows, onClose }: { rows: ProductRow[]; onClose: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(rows.map((row) => [row.id, Math.max(1, Math.min(row.quantity, 999))])));
  const [layout, setLayout] = useState("A4");
  const [showPrice, setShowPrice] = useState(true);
  const total = rows.reduce((sum, row) => sum + (counts[row.id] || 0), 0);

  function print() {
    const items = rows.filter((row) => (counts[row.id] || 0) > 0).map((row) => `${row.id}:${counts[row.id]}`).join(",");
    if (!items) return;
    window.open(`/api/admin/print/labels?items=${encodeURIComponent(items)}&layout=${layout}&price=${showPrice ? 1 : 0}`, "_blank", "noopener");
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <div className="grid max-h-[calc(100vh-2rem)] w-full max-w-2xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-lg font-semibold">In tem mã vạch</h2><Button variant="outline" onClick={onClose}>Đóng</Button></div>
        <div className="grid gap-4 overflow-y-auto p-5">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Khổ tem"><select className={inputClass} value={layout} onChange={(event) => setLayout(event.target.value)}>{LABEL_LAYOUTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold"><input type="checkbox" checked={showPrice} onChange={(event) => setShowPrice(event.target.checked)} />In giá bán trên tem</label>
          </div>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Hàng hóa</th><th className="py-2">Mã vạch</th><th className="py-2 text-right">Tồn</th><th className="w-24 py-2 text-right">Số tem</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-slate-100">
                  <td className="py-2 pr-2"><span className="font-semibold">{row.name}</span></td>
                  <td className="py-2 pr-2 font-mono text-xs">{row.barcode || row.sku}</td>
                  <td className="py-2 text-right">{row.quantity}</td>
                  <td className="py-2 text-right"><input aria-label={`Số tem ${row.name}`} className={`${inputClass} text-right`} type="number" min="0" max="999" value={counts[row.id] ?? 0} onChange={(event) => setCounts((current) => ({ ...current, [row.id]: Math.max(0, Math.min(999, Math.trunc(Number(event.target.value) || 0))) }))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
          <span className="text-sm font-semibold text-slate-600">Tổng {total} tem{total > 1000 ? " (tối đa 1.000 tem mỗi lần in)" : ""}</span>
          <Button onClick={print} disabled={!total}>In tem</Button>
        </div>
      </div>
    </div>
  );
}

function ProductBulkBar({ categoryId, filteredRows, query, selectedRows, status, stockFilter, onClear, barcodeLabelsEnabled }: { categoryId: string; filteredRows: ProductRow[]; query: string; selectedRows: ProductRow[]; status: string; stockFilter: string; onClear: () => void; barcodeLabelsEnabled: boolean }) {
  const activeRows = selectedRows.length ? selectedRows : filteredRows;
  const firstRow = activeRows[0];
  const totalAvailable = activeRows.reduce((sum, row) => sum + row.quantity - row.reservedQuantity, 0);
  const totalValue = activeRows.reduce((sum, row) => sum + row.quantity * row.costPrice, 0);
  const lowStock = activeRows.filter((row) => row.quantity - row.reservedQuantity <= row.minStock).length;
  const label = selectedRows.length ? `${selectedRows.length} sản phẩm đã chọn` : `${filteredRows.length} sản phẩm đang lọc`;
  const exportHref = productExportHref(query, categoryId, status, stockFilter);
  const [labelRows, setLabelRows] = useState<ProductRow[] | null>(null);

  if (!filteredRows.length) return null;

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-white px-4 py-3 shadow-sm">
      <div className="grid gap-1">
        <strong className="text-sm">{label}</strong>
        <p className="text-xs font-semibold text-slate-500">
          Khả dụng {totalAvailable} · Tồn thấp {lowStock} · Giá trị {money(totalValue)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {firstRow ? (
          <>
            <a className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" href={inventoryHref(firstRow)}>Mở tồn kho mã đầu</a>
            <a className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50" href={purchaseHref(firstRow)}><PackagePlus className="size-4" />Nhập mã đầu</a>
          </>
        ) : null}
        <button
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50"
          onClick={() => exportProductsCsv(activeRows)}
          type="button"
        >
          <Download className="size-4" />
          Xuất CSV
        </button>
        <a className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" href={exportHref}>
          <Download className="size-4" />
          Tải CSV
        </a>
        {barcodeLabelsEnabled ? <button className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={() => setLabelRows(activeRows.slice(0, 200))} type="button">
          <Barcode className="size-4" />
          In tem mã vạch
        </button> : null}
        {selectedRows.length ? <button className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={onClear} type="button">Bỏ chọn</button> : null}
      </div>
      {labelRows ? <LabelPrintModal rows={labelRows} onClose={() => setLabelRows(null)} /> : null}
    </section>
  );
}

function ProductDetail({ row, rows, attributes, sessionToken, onClose, variantsEnabled, productionsEnabled }: { variantsEnabled: boolean; productionsEnabled: boolean; row: ProductRow; rows: ProductRow[]; attributes: StandardAttribute[]; sessionToken: string; onClose: () => void }) {
  const [tab, setTab] = React.useState<"info" | "units" | "variants" | "gallery" | "recipe">("info");
  const variants = rows.filter((item) => item.parentId === row.id).map(toVariant);
  const available = row.quantity - row.reservedQuantity;
  const productInventoryHref = inventoryHref(row);
  const productPurchaseHref = purchaseHref(row);
  const categoryHref = row.categoryId ? `/admin/categories?search=${encodeURIComponent(row.categoryName || "")}` : "/admin/categories";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <section className="grid max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-lg font-semibold">{row.name}</h2><Button variant="outline" onClick={onClose}>Đóng</Button></div>
        <div className="flex gap-2 border-b border-slate-100 px-5 pt-2">
          <button onClick={() => setTab("info")} className={"px-4 py-2 text-sm font-semibold border-b-2 " + (tab === "info" ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>Thông tin</button>
          <button onClick={() => setTab("gallery")} className={"px-4 py-2 text-sm font-semibold border-b-2 " + (tab === "gallery" ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>
            Ảnh gallery {row.images.length > 0 ? <span className="ml-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-xs">{row.images.length}</span> : null}
          </button>
          <button onClick={() => setTab("units")} className={"px-4 py-2 text-sm font-semibold border-b-2 " + (tab === "units" ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>Đơn vị tính</button>
          {productionsEnabled ? <button onClick={() => setTab("recipe")} className={"px-4 py-2 text-sm font-semibold border-b-2 " + (tab === "recipe" ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>Định lượng {row.components.length ? <span className="ml-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-xs">{row.components.length}</span> : null}</button> : null}
          {variantsEnabled ? <button onClick={() => setTab("variants")} className={"px-4 py-2 text-sm font-semibold border-b-2 " + (tab === "variants" ? "border-slate-800 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700")}>Biến thể {row.variantCount ? <span className="ml-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-xs">{row.variantCount}</span> : null}</button> : null}
        </div>
        <div className="grid gap-4 overflow-y-auto p-5">
          {tab === "info" ? (
            <>
              <div className="flex flex-wrap gap-2">
                <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={productInventoryHref}>Mở tồn kho</a>
                <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50" href={productPurchaseHref}>Tạo đơn nhập</a>
                <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={categoryHref}>Mở danh mục</a>
              </div>
              <section className="grid gap-3 md:grid-cols-3">
                <Info label="SKU" value={row.sku} />
                <Info label="Slug" value={row.slug} />
                <Info label="Danh mục" value={row.categoryName || "-"} />
                {variantsEnabled ? <Info label="Thương hiệu" value={row.brandName || "-"} /> : null}
                <Info label="Vị trí" value={row.location || "-"} />
                <Info label="Mã vạch" value={row.barcode || `${row.sku} (theo mã hàng)`} />
                <Info label="Trọng lượng" value={row.weightGram ? `${row.weightGram} g` : "-"} />
                <Info label="Giá vốn" value={priceText(row, row.costPrice)} />
                <Info label="Giá bán" value={priceText(row, row.salePrice)} />
                <Info label="Giá khuyến mãi" value={row.promotionPrice ? priceText(row, row.promotionPrice) : "-"} />
                <Info label="Loại hàng" value={TYPE_LABELS[row.productType]} />
                <Info label="Đơn vị tính" value={row.units.length ? `${row.unit} (${row.units.map((unit) => `${unit.name} = ${unit.conversion} ${row.unit}`).join(", ")})` : row.unit} />
                <Info label="Tồn tổng" value={row.quantity} />
                <Info label="Đang giữ" value={row.reservedQuantity} />
                <Info label="Khả dụng" value={available} />
                <Info label="Định mức tồn" value={`${row.minStock} đến ${row.maxStock ?? "không giới hạn"}`} />
                <Info label="Trạng thái" value={viStatus(row.status)} />
                <Info label="Cập nhật" value={dateTimeText(row.updatedAt)} />
              </section>
              <section className="grid gap-3">
                <Info label="Mô tả ngắn" value={row.shortDescription || "-"} wide />
                <Info label="Thumbnail URL" value={row.thumbnail || "-"} wide />
                <Info label="Mô tả chi tiết" value={row.description || "-"} wide />
                <Info label="Meta Title" value={row.metaTitle || "-"} wide />
                <Info label="Meta Description" value={row.metaDescription || "-"} wide />
                <Info label="Tags" value={row.tags || "-"} wide />
              </section>
            </>
          ) : tab === "units" ? (
            <UnitsPanel key={`${row.id}-${row.unit}-${row.units.length}`} product={toVariant(row)} />
          ) : tab === "recipe" ? (
            <RecipePanel
              key={`${row.id}-${row.productType}-${row.components.length}`}
              product={{ id: row.id, name: row.name, unit: row.unit, productType: row.productType, components: row.components, quantity: row.quantity, reservedQuantity: row.reservedQuantity }}
              materials={rows.filter((item) => item.id !== row.id && item.status !== "ARCHIVED" && (item.productType === "GOODS" || item.productType === "MANUFACTURED")).map((item) => ({ id: item.id, name: item.name, sku: item.sku, unit: item.unit, costPrice: item.costPrice, available: item.quantity - item.reservedQuantity }))}
            />
          ) : tab === "variants" ? (
            <VariantsPanel product={toVariant(row)} variants={variants} parentName={row.parentName} standards={attributes} />
          ) : (
            <ProductGalleryPanel productId={row.id} images={row.images} sessionToken={sessionToken} />
          )}
        </div>
      </section>
    </div>
  );
}

function toVariant(row: ProductRow) {
  return { id: row.id, name: row.name, sku: row.sku, unit: row.unit, units: row.units, salePrice: row.salePrice, attributes: row.attributes, quantity: row.quantity, status: row.status };
}

function Info({ label, value, wide }: { label: string; value: string | number; wide?: boolean }) {
  return <div className={`rounded-lg bg-slate-50 p-3 ${wide ? "md:col-span-3" : ""}`}><span className="text-xs font-semibold text-slate-500">{label}</span><strong className="mt-1 block break-words text-sm text-slate-900">{value}</strong></div>;
}

function ProductModal({ modal, categories, brands, variantsEnabled, batchesEnabled, weighingEnabled, sessionToken, onClose }: { modal: Extract<ModalState, { mode: "create" } | { mode: "edit"; row: ProductRow }>; categories: CategoryOption[]; brands: CategoryOption[]; variantsEnabled: boolean; batchesEnabled: boolean; weighingEnabled: boolean; sessionToken: string; onClose: () => void }) {
  const row = modal.mode === "edit" ? modal.row : null;
  // Nhãn giá/tồn đổi theo ô "Bán theo cân" đang tích (server đổi giá kg sang gram khi lưu).
  const [weighed, setWeighed] = useState(row?.soldByWeight || false);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <form action="/api/admin/products" method="post" className="grid max-h-[calc(100vh-2rem)] w-full max-w-4xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <input type="hidden" name="sessionToken" value={sessionToken} />
        <input type="hidden" name="mode" value={row ? "update" : "create"} />
        {row ? <input type="hidden" name="id" value={row.id} /> : null}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-lg font-semibold">{row ? "Sửa sản phẩm" : "Tạo sản phẩm"}</h2><Button variant="outline" onClick={onClose}>Đóng</Button></div>
        <div className="grid gap-4 overflow-y-auto p-5">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Tên sản phẩm"><input required className={inputClass} name="name" defaultValue={row?.name || ""} /></Field>
            <Field label="SKU"><input className={inputClass} name="sku" defaultValue={row?.sku || ""} placeholder="Tự tạo nếu bỏ trống" /></Field>
            <Field label="Mã vạch"><input className={inputClass} name="barcode" maxLength={48} pattern="[ -~]{1,48}" title="Chữ không dấu, số, ký hiệu" defaultValue={row?.barcode || ""} placeholder="Bỏ trống = in theo SKU" /></Field>
            <Field label="Slug"><input className={inputClass} name="slug" defaultValue={row?.slug || ""} placeholder="Tự tạo nếu bỏ trống" /></Field>
            <Field label="Danh mục"><select className={inputClass} name="categoryId" defaultValue={row?.categoryId || ""}><option value="">Chưa chọn</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
            {variantsEnabled ? <Field label="Thương hiệu"><select className={inputClass} name="brandId" defaultValue={row?.brandId || ""}><option value="">Chưa chọn</option>{brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}{row?.brandId && !brands.some((item) => item.id === row.brandId) ? <option value={row.brandId}>{row.brandName || "Thương hiệu ngừng dùng"}</option> : null}</select></Field> : null}
            <Field label="Vị trí (giá, kệ)"><input className={inputClass} name="location" maxLength={60} defaultValue={row?.location || ""} placeholder="Kệ A2" /></Field>
            <Field label={`Giá vốn${weighed ? " / kg" : ""}`}><input className={inputClass} name="costPrice" type="number" min="0" defaultValue={row?.soldByWeight ? perKg(row.costPrice) : row?.costPrice || 0} /></Field>
            <Field label={`Giá bán${weighed ? " / kg" : ""}`}><input className={inputClass} name="salePrice" type="number" min="0" defaultValue={row?.soldByWeight ? perKg(row.salePrice) : row?.salePrice || 0} /></Field>
            <Field label={`Giá khuyến mãi${weighed ? " / kg" : ""}`}><input className={inputClass} name="promotionPrice" type="number" min="0" defaultValue={row?.promotionPrice ? (row.soldByWeight ? perKg(row.promotionPrice) : row.promotionPrice) : ""} /></Field>
            <Field label={`Tồn kho ban đầu${weighed ? " (gram)" : ""}`}><input className={inputClass} name="stockQuantity" type="number" min="0" defaultValue={row?.quantity || 0} disabled={Boolean(row)} /></Field>
            <Field label="Đơn vị tính cơ bản"><input className={inputClass} name="unit" maxLength={30} defaultValue={row?.unit || "Cái"} /></Field>
            <Field label={`Tồn tối thiểu${weighed ? " (gram)" : ""}`}><input className={inputClass} name="minStock" type="number" min="0" defaultValue={row?.minStock || 0} /></Field>
            <Field label={`Tồn tối đa${weighed ? " (gram)" : ""}`}><input className={inputClass} name="maxStock" type="number" min="0" defaultValue={row?.maxStock ?? ""} placeholder="Không giới hạn" /></Field>
            <Field label="Trọng lượng (gram)"><input className={inputClass} name="weightGram" type="number" min="0" defaultValue={row?.weightGram ?? ""} placeholder="Dùng khi giao hàng" /></Field>
            {weighingEnabled ? <Field label="Bán theo cân"><label className="flex h-10 items-center gap-2 text-sm"><input name="soldByWeight" type="checkbox" defaultChecked={row?.soldByWeight || false} onChange={(event) => setWeighed(event.target.checked)} /> Tồn, số lượng tính bằng gram; giá nhập theo kg</label></Field> : null}
            {weighingEnabled ? <Field label="Mã PLU trên tem cân"><input className={inputClass} name="scaleCode" inputMode="numeric" maxLength={5} pattern="\d{5}" defaultValue={row?.scaleCode || ""} placeholder="5 chữ số, ví dụ 00123" /></Field> : null}
            {batchesEnabled ? <Field label="Lô, hạn sử dụng"><label className="flex h-10 items-center gap-2 text-sm"><input name="trackExpiry" type="checkbox" defaultChecked={row?.trackExpiry || false} /> Quản lý theo lô và hạn sử dụng</label></Field> : null}
            <Field label="Trạng thái"><select className={inputClass} name="status" defaultValue={row?.status || "DRAFT"}>{statuses.map((item) => <option key={item} value={item}>{viStatus(item)}</option>)}</select></Field>
            <Field label="Mô tả ngắn" wide><input className={inputClass} name="shortDescription" defaultValue={row?.shortDescription || ""} /></Field>
            <Field label="Ảnh thumbnail URL" wide><input className={inputClass} name="thumbnail" defaultValue={row?.thumbnail || ""} /></Field>
            <Field label="Mô tả chi tiết" wide><textarea className={textareaClass} name="description" rows={4} defaultValue={row?.description || ""} /></Field>
            <Field label="Meta Title (SEO)" wide><input className={inputClass} name="metaTitle" defaultValue={row?.metaTitle || ""} placeholder="Tiêu đề hiển thị trên Google (mặc định dùng tên sản phẩm)" /></Field>
            <Field label="Meta Description (SEO)" wide><textarea className={textareaClass} name="metaDescription" rows={2} defaultValue={row?.metaDescription || ""} placeholder="Mô tả ngắn hiển thị trên Google (tối đa 160 ký tự)" /></Field>
            <Field label="Tags (phân cách bằng dấu phẩy)" wide><input className={inputClass} name="tags" defaultValue={row?.tags || ""} placeholder="yoga, sức khỏe, thể thao" /></Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4"><Button variant="outline" onClick={onClose}>Huỷ</Button><Button type="submit">Lưu</Button></div>
      </form>
    </div>
  );
}

function ArchiveButton({ row, sessionToken }: { row: ProductRow; sessionToken: string }) {
  return (
    <form action="/api/admin/products/archive" method="post" onSubmit={(event) => { if (!confirm("Lưu trữ sản phẩm này?")) event.preventDefault(); }}>
      <input type="hidden" name="sessionToken" value={sessionToken} />
      <input type="hidden" name="id" value={row.id} />
      <button className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Lưu trữ</button>
    </form>
  );
}

function SortableTh({ label, active, direction, onClick }: { label: string; active: boolean; direction: "asc" | "desc"; onClick: () => void }) {
  return <th className="px-4 py-3"><button className="inline-flex items-center gap-1 font-semibold" onClick={onClick}>{label}{active ? direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}</button></th>;
}

function toggleSort(nextKey: SortKey, sortKey: SortKey, sortDirection: "asc" | "desc", setSortKey: (key: SortKey) => void, setSortDirection: (direction: "asc" | "desc") => void, resetPage: () => void) {
  resetPage();
  if (nextKey === sortKey) setSortDirection(sortDirection === "asc" ? "desc" : "asc");
  else {
    setSortKey(nextKey);
    setSortDirection(nextKey === "updatedAt" ? "desc" : "asc");
  }
}

function compareProducts(left: ProductRow, right: ProductRow, key: SortKey, direction: "asc" | "desc") {
  const modifier = direction === "asc" ? 1 : -1;
  if (key === "updatedAt") return (new Date(left.updatedAt).getTime() - new Date(right.updatedAt).getTime()) * modifier;
  if (key === "salePrice" || key === "quantity") return (left[key] - right[key]) * modifier;
  return String(left[key]).localeCompare(String(right[key]), "vi") * modifier;
}

function stockTone(row: ProductRow): Tone {
  const available = row.quantity - row.reservedQuantity;
  if (available <= 0) return "red";
  if (row.quantity <= row.minStock) return "amber";
  return "blue";
}

function statusTone(status: string): Tone {
  return ({ ACTIVE: "blue", DRAFT: "amber", HIDDEN: "slate", ARCHIVED: "red" } as Record<string, Tone>)[status] || "slate";
}

function inventoryHref(row: ProductRow) {
  return `/admin/inventory?search=${encodeURIComponent(row.sku)}`;
}

function purchaseHref(row: ProductRow) {
  const available = row.quantity - row.reservedQuantity;
  const suggestedQuantity = Math.max(row.minStock + 1 - available, 1);
  const params = new URLSearchParams({ productId: row.id, quantity: String(suggestedQuantity), note: "Tạo từ bảng sản phẩm" });
  return `/admin/purchases?${params.toString()}`;
}

function productExportHref(query: string, categoryId: string, status: string, stockFilter: string) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("search", query.trim());
  if (categoryId) params.set("categoryId", categoryId);
  if (status) params.set("status", status);
  if (stockFilter) params.set("stock", stockFilter);
  const suffix = params.toString();
  return `/api/admin/products/export${suffix ? `?${suffix}` : ""}`;
}

function exportProductsCsv(rows: ProductRow[]) {
  const header = ["name", "sku", "category", "status", "costPrice", "salePrice", "promotionPrice", "quantity", "reservedQuantity", "available", "minStock", "updatedAt"];
  const body = rows.map((row) => [
    row.name,
    row.sku,
    row.categoryName || "",
    viStatus(row.status),
    row.costPrice,
    row.salePrice,
    row.promotionPrice ?? "",
    row.quantity,
    row.reservedQuantity,
    row.quantity - row.reservedQuantity,
    row.minStock,
    dateTimeText(row.updatedAt),
  ]);
  const csv = [header, ...body].map((line) => line.map(csvCell).join(",")).join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `shoponline-products-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function viStatus(status: string) {
  return ({ ACTIVE: "Đang bán", DRAFT: "Nháp", HIDDEN: "Ẩn", ARCHIVED: "Lưu trữ" } as Record<string, string>)[status] || status;
}

/** Hàng cân lưu giá theo gram, hiện theo kg. */
function priceText(row: { soldByWeight: boolean }, value: number) {
  return row.soldByWeight ? `${money(perKg(value))}/kg` : money(value);
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
}

function dateText(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short" }).format(new Date(value));
}

function dateTimeText(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
