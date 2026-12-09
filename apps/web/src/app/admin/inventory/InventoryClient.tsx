"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Download, Eye, Minus, PackagePlus, RotateCcw } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, PageHeader, SearchField, SelectField, StatusBadge, textareaClass, type Tone } from "@/components/admin/ui";

type InventoryRow = {
  productId: string;
  name: string;
  sku: string;
  categoryName: string | null;
  costPrice: number;
  salePrice: number;
  minStock: number;
  status: string;
  quantity: number;
  reservedQuantity: number;
  /** Stock of the current working branch. */
  branchQuantity: number;
  branchStocks: Array<{ name: string; quantity: number }>;
  updatedAt: string;
  lastTransactionAt: string | null;
};

type TransactionRow = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: string;
  quantity: number;
  beforeQuantity: number;
  afterQuantity: number;
  note: string | null;
  branchName: string | null;
  createdAt: string;
};

type ModalState = { mode: "detail"; row: InventoryRow } | { mode: "transaction"; transaction: TransactionRow } | { mode: "import" | "export" | "adjust"; row?: InventoryRow; suggestedQuantity?: number; suggestedNote?: string } | null;
type SortKey = "updatedAt" | "name" | "sku" | "quantity" | "reservedQuantity" | "available" | "value";

const inventoryTableViewportClass = "max-h-[620px] overflow-auto";
const transactionTableViewportClass = "max-h-[560px] overflow-auto";

type BranchView = { name: string; multi: boolean };

export function InventoryClient({ rows, transactions, sessionToken, initialQuery = "", branch = { name: "", multi: false } }: { rows: InventoryRow[]; transactions: TransactionRow[]; sessionToken: string; initialQuery?: string; branch?: BranchView }) {
  const [query, setQuery] = useState(initialQuery);
  const [stockFilter, setStockFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updatedAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [modal, setModal] = useState<ModalState>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows
      .filter((row) => {
        const matchesTerm = !term || [row.name, row.sku, row.categoryName || ""].some((value) => value.toLowerCase().includes(term));
        const matchesStock = !stockFilter || matchesStockFilter(row, stockFilter);
        return matchesTerm && matchesStock;
      })
      .sort((left, right) => compareInventory(left, right, sortKey, sortDirection));
  }, [query, rows, sortDirection, sortKey, stockFilter]);

  const visibleRows = filtered;
  const selectedRows = filtered.filter((row) => selectedIds.has(row.productId));
  const selectedVisibleCount = visibleRows.filter((row) => selectedIds.has(row.productId)).length;
  const allVisibleSelected = Boolean(visibleRows.length) && selectedVisibleCount === visibleRows.length;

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
      if (allVisibleSelected) visibleRows.forEach((row) => next.delete(row.productId));
      else visibleRows.forEach((row) => next.add(row.productId));
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Kho và hàng hóa / Kho hàng"
        title="Quản lý kho"
        description={branch.multi ? `Tồn tổng của cửa hàng và tồn tại chi nhánh ${branch.name}. Nhập, xuất, điều chỉnh áp dụng cho chi nhánh đang chọn.` : "Theo dõi tồn kho khả dụng, hàng đang giữ cho đơn, cảnh báo tồn thấp và lịch sử nhập xuất điều chỉnh."}
        action={
          <>
            <Button onClick={() => setModal({ mode: "import" })}><PackagePlus className="mr-2 size-4" />Nhập kho</Button>
            <Button variant="outline" onClick={() => setModal({ mode: "export" })}><Minus className="mr-2 size-4" />Xuất kho</Button>
            <Button variant="outline" onClick={() => setModal({ mode: "adjust" })}><RotateCcw className="mr-2 size-4" />Điều chỉnh</Button>
          </>
        }
      />

      {initialQuery ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Đang mở tồn kho theo từ khóa <span className="font-mono">{initialQuery}</span>.
        </div>
      ) : null}

      <FilterBar resultText={`${filtered.length} / ${rows.length} mã hàng`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên, SKU, danh mục" />
        <SelectField label="Tình trạng tồn" value={stockFilter} onChange={setStockFilter}>
          <option value="">Tất cả</option>
          <option value="AVAILABLE">Còn khả dụng</option>
          <option value="LOW">Tồn thấp</option>
          <option value="OUT">Hết khả dụng</option>
          <option value="RESERVED">Có hàng đang giữ</option>
          <option value="NEGATIVE">Âm khả dụng</option>
          <option value="STALE">Hàng chậm luân chuyển</option>
          <option value="NO_TRANSACTION">Chưa có lịch sử kho</option>
        </SelectField>
        <SelectField label="Sắp xếp" value={`${sortKey}:${sortDirection}`} onChange={(value) => { const [key, direction] = value.split(":") as [SortKey, "asc" | "desc"]; setSortKey(key); setSortDirection(direction); }}>
          <option value="updatedAt:desc">Mới cập nhật</option>
          <option value="quantity:asc">Tồn thấp trước</option>
          <option value="quantity:desc">Tồn cao trước</option>
          <option value="available:asc">Khả dụng thấp trước</option>
          <option value="value:desc">Giá trị cao trước</option>
          <option value="name:asc">Tên A-Z</option>
        </SelectField>
      </FilterBar>

      <InventoryBulkBar
        filteredRows={filtered}
        query={query}
        selectedRows={selectedRows}
        stockFilter={stockFilter}
        onClear={clearSelection}
        onImportFirst={(row) => setModal({ mode: "import", row, suggestedQuantity: suggestedImportQuantity(row), suggestedNote: "Nhập nhanh từ bảng tồn kho" })}
      />

      <DataPanel>
        <div className={inventoryTableViewportClass}>
          <table className="w-full min-w-[1140px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
              <tr>
                <th className="w-12 px-4 py-3">
                  <input
                    aria-label="Chọn tất cả mã hàng đang lọc"
                    checked={allVisibleSelected}
                    className="size-4 rounded border-slate-300"
                    onChange={toggleVisibleRows}
                    type="checkbox"
                  />
                </th>
                <SortableTh label="Sản phẩm" active={sortKey === "name"} direction={sortDirection} onClick={() => toggleSort("name", sortKey, sortDirection, setSortKey, setSortDirection)} />
                <th className="px-4 py-3 font-semibold">Danh mục</th>
                <SortableTh label={branch.multi ? "Tồn tổng" : "Tồn"} active={sortKey === "quantity"} direction={sortDirection} onClick={() => toggleSort("quantity", sortKey, sortDirection, setSortKey, setSortDirection)} />
                {branch.multi ? <th className="px-4 py-3 font-semibold">Tồn {branch.name}</th> : null}
                <SortableTh label="Đang giữ" active={sortKey === "reservedQuantity"} direction={sortDirection} onClick={() => toggleSort("reservedQuantity", sortKey, sortDirection, setSortKey, setSortDirection)} />
                <SortableTh label="Khả dụng" active={sortKey === "available"} direction={sortDirection} onClick={() => toggleSort("available", sortKey, sortDirection, setSortKey, setSortDirection)} />
                <th className="px-4 py-3 font-semibold">Min</th>
                <SortableTh label="Giá trị" active={sortKey === "value"} direction={sortDirection} onClick={() => toggleSort("value", sortKey, sortDirection, setSortKey, setSortDirection)} />
                <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const available = availableOf(row);
                return (
                  <tr key={row.productId} className="border-t border-slate-100 align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <input
                        aria-label={`Chọn mã hàng ${row.sku}`}
                        checked={selectedIds.has(row.productId)}
                        className="size-4 rounded border-slate-300"
                        onChange={() => toggleRow(row.productId)}
                        type="checkbox"
                      />
                    </td>
                    <td className="px-4 py-3"><strong>{row.name}</strong><p className="mt-1 font-mono text-xs text-slate-500">{row.sku}</p></td>
                    <td className="px-4 py-3">{row.categoryName || "-"}</td>
                    <td className="px-4 py-3 font-semibold">{row.quantity}</td>
                    {branch.multi ? <td className="px-4 py-3">{row.branchQuantity}</td> : null}
                    <td className="px-4 py-3">{row.reservedQuantity}</td>
                    <td className="px-4 py-3"><StatusBadge tone={stockTone(row)}>{available}</StatusBadge></td>
                    <td className="px-4 py-3">{row.minStock}</td>
                    <td className="px-4 py-3">{money(row.quantity * row.costPrice)}</td>
                    <td className="px-4 py-3"><div className="flex flex-wrap justify-end gap-2"><RowButton label="Xem" icon={<Eye className="size-4" />} onClick={() => setModal({ mode: "detail", row })} /><RowButton label="Nhập" onClick={() => setModal({ mode: "import", row })} /><RowButton label="Xuất" onClick={() => setModal({ mode: "export", row })} /><RowButton label="Điều chỉnh" onClick={() => setModal({ mode: "adjust", row })} /></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visibleRows.length ? <EmptyState title="Không có dữ liệu tồn kho phù hợp" description="Thử đổi bộ lọc, từ khóa tìm kiếm hoặc kiểm tra lại danh sách sản phẩm đang hoạt động." /> : null}
      </DataPanel>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><h2 className="font-semibold">Giao dịch gần đây</h2><span className="text-sm font-semibold text-slate-500">{transactions.length} dòng mới nhất</span></div>
        <div className={transactionTableViewportClass}><table className="w-full min-w-[1020px] text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-100 text-slate-600"><tr><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Sản phẩm</th><th className="px-4 py-3">Loại</th><th className="px-4 py-3">SL</th><th className="px-4 py-3">Trước</th><th className="px-4 py-3">Sau</th><th className="px-4 py-3">Ghi chú</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead><tbody>{transactions.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-4 py-3">{dateText(item.createdAt)}</td><td className="px-4 py-3"><strong>{item.productName}</strong><p className="font-mono text-xs text-slate-500">{item.sku}</p></td><td className="px-4 py-3"><StatusBadge tone={transactionTone(item.type)}>{viType(item.type)}</StatusBadge></td><td className="px-4 py-3 font-semibold">{item.quantity}</td><td className="px-4 py-3">{item.beforeQuantity}</td><td className="px-4 py-3">{item.afterQuantity}</td><td className="px-4 py-3">{item.branchName && branch.multi ? <span className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{item.branchName}</span> : null}{item.note || "-"}</td><td className="px-4 py-3 text-right"><button type="button" className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50" onClick={() => setModal({ mode: "transaction", transaction: item })}>Xem</button></td></tr>)}</tbody></table></div>
      </section>

      {modal?.mode === "detail" ? <InventoryDetail row={modal.row} transactions={transactions} branch={branch} onClose={() => setModal(null)} /> : null}
      {modal?.mode === "transaction" ? <TransactionDetail transaction={modal.transaction} onClose={() => setModal(null)} /> : null}
      {modal && modal.mode !== "detail" && modal.mode !== "transaction" ? <InventoryModal modal={modal} products={rows} sessionToken={sessionToken} branch={branch} onClose={() => setModal(null)} /> : null}
    </AdminPage>
  );
}

function InventoryBulkBar({ filteredRows, query, selectedRows, stockFilter, onClear, onImportFirst }: { filteredRows: InventoryRow[]; query: string; selectedRows: InventoryRow[]; stockFilter: string; onClear: () => void; onImportFirst: (row: InventoryRow) => void }) {
  const activeRows = selectedRows.length ? selectedRows : filteredRows;
  const firstRow = activeRows[0];
  const totalQuantity = activeRows.reduce((sum, row) => sum + row.quantity, 0);
  const totalReserved = activeRows.reduce((sum, row) => sum + row.reservedQuantity, 0);
  const totalAvailable = activeRows.reduce((sum, row) => sum + availableOf(row), 0);
  const totalValue = activeRows.reduce((sum, row) => sum + row.quantity * row.costPrice, 0);
  const lowStock = activeRows.filter((row) => availableOf(row) <= row.minStock).length;
  const label = selectedRows.length ? `${selectedRows.length} mã hàng đã chọn` : `${filteredRows.length} mã hàng đang lọc`;
  const exportHref = inventoryExportHref(query, stockFilter);

  if (!filteredRows.length) return null;

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="grid gap-1">
        <strong className="text-sm">{label}</strong>
        <p className="text-xs font-semibold text-slate-500">
          Tổng {totalQuantity} · Giữ {totalReserved} · Khả dụng {totalAvailable} · Tồn thấp {lowStock} · Giá trị {money(totalValue)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {firstRow ? (
          <>
            <a className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" href={`/admin/products?search=${encodeURIComponent(firstRow.sku)}`}>Mở sản phẩm mã đầu</a>
            <a className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50" href={purchaseHref(firstRow, suggestedImportQuantity(firstRow))}><PackagePlus className="size-4" />Tạo đơn nhập</a>
            <button className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={() => onImportFirst(firstRow)} type="button">Nhập nhanh</button>
          </>
        ) : null}
        <button className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={() => exportInventoryCsv(activeRows)} type="button"><Download className="size-4" />Xuất CSV</button>
        <a className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" href={exportHref}><Download className="size-4" />Tải CSV</a>
        {selectedRows.length ? <button className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={onClear} type="button">Bỏ chọn</button> : null}
      </div>
    </section>
  );
}

function InventoryDetail({ row, transactions, branch, onClose }: { row: InventoryRow; transactions: TransactionRow[]; branch: BranchView; onClose: () => void }) {
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionRow | null>(null);
  const available = availableOf(row);
  const relatedTransactions = transactions.filter((item) => item.sku === row.sku);
  const productHref = `/admin/products?search=${encodeURIComponent(row.sku)}`;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <section className="grid max-h-[calc(100vh-2rem)] w-full max-w-4xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">{row.name}</h2>
            <p className="mt-1 font-mono text-xs text-slate-500">{row.sku}</p>
          </div>
          <Button variant="outline" onClick={onClose}>Đóng</Button>
        </div>
        <div className="grid gap-4 overflow-y-auto p-5">
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={productHref}>Mở sản phẩm</a>
          </div>
          <section className="grid gap-3 md:grid-cols-4">
            <Info label="Danh mục" value={row.categoryName || "-"} />
            <Info label="Trạng thái" value={viStatus(row.status)} />
            <Info label="Cập nhật" value={dateText(row.updatedAt)} />
            <Info label="Tồn tối thiểu" value={row.minStock} />
            <Info label="Tồn tổng" value={row.quantity} />
            <Info label="Đang giữ" value={row.reservedQuantity} />
            <Info label="Khả dụng" value={available} tone={stockTone(row)} />
            <Info label="Giá trị tồn" value={money(row.quantity * row.costPrice)} />
            {row.branchStocks.length > 1 ? row.branchStocks.map((stock) => <Info key={stock.name} label={`Tồn ${stock.name}`} value={stock.quantity} />) : null}
            <Info label="Giá vốn" value={money(row.costPrice)} />
            <Info label="Giá bán" value={money(row.salePrice)} />
            <Info label="Lợi nhuận gộp/sp" value={money(row.salePrice - row.costPrice)} />
            <Info label="Biên gộp" value={row.salePrice ? `${Math.round(((row.salePrice - row.costPrice) / row.salePrice) * 100)}%` : "0%"} />
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h3 className="font-semibold">Giao dịch của mã hàng</h3>
              <span className="text-sm font-semibold text-slate-500">{relatedTransactions.length} dòng gần nhất</span>
            </div>
            {relatedTransactions.length ? (
              <div className={transactionTableViewportClass}>
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600"><tr><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Loại</th><th className="px-4 py-3">SL</th><th className="px-4 py-3">Trước</th><th className="px-4 py-3">Sau</th><th className="px-4 py-3">Ghi chú</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
                  <tbody>{relatedTransactions.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-4 py-3">{dateText(item.createdAt)}</td><td className="px-4 py-3"><StatusBadge tone={transactionTone(item.type)}>{viType(item.type)}</StatusBadge></td><td className="px-4 py-3 font-semibold">{item.quantity}</td><td className="px-4 py-3">{item.beforeQuantity}</td><td className="px-4 py-3">{item.afterQuantity}</td><td className="px-4 py-3">{item.branchName && branch.multi ? <span className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{item.branchName}</span> : null}{item.note || "-"}</td><td className="px-4 py-3 text-right"><button type="button" className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50" onClick={() => { setSelectedTransaction(item) }}>Xem</button></td></tr>)}</tbody>
                </table>
              </div>
            ) : <EmptyState title="Chưa có giao dịch gần đây" description="Các lần nhập, xuất, điều chỉnh của mã hàng này sẽ xuất hiện tại đây." />}
          </section>
        </div>
      </section>
      {selectedTransaction ? <TransactionDetail transaction={selectedTransaction} onClose={() => setSelectedTransaction(null)} /> : null}
    </div>
  );
}

function TransactionDetail({ transaction, onClose }: { transaction: TransactionRow; onClose: () => void }) {
  const productHref = `/admin/products?search=${encodeURIComponent(transaction.sku)}`;
  const inventoryHref = `/admin/inventory?search=${encodeURIComponent(transaction.sku)}`;
  const delta = transaction.afterQuantity - transaction.beforeQuantity;

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/45 p-4">
      <section className="grid w-full max-w-2xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold">Chi tiết giao dịch kho</h2>
            <p className="mt-1 font-mono text-xs text-slate-500">{transaction.id}</p>
          </div>
          <Button variant="outline" onClick={onClose}>Đóng</Button>
        </div>
        <div className="grid gap-4 p-5">
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={productHref}>Mở sản phẩm</a>
            <a className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50" href={inventoryHref}>Mở tồn kho</a>
          </div>
          <section className="grid gap-3 md:grid-cols-3">
            <Info label="Sản phẩm" value={transaction.productName} />
            <Info label="SKU" value={transaction.sku} />
            <Info label="Loại" value={viType(transaction.type)} tone={transactionTone(transaction.type)} />
            <Info label="Số lượng ghi nhận" value={transaction.quantity} />
            <Info label="Tồn trước" value={transaction.beforeQuantity} />
            <Info label="Tồn sau" value={transaction.afterQuantity} />
            <Info label="Chênh lệch tồn" value={delta > 0 ? `+${delta}` : delta} tone={delta > 0 ? "emerald" : delta < 0 ? "red" : "slate"} />
            <Info label="Thời gian" value={dateText(transaction.createdAt)} />
            <Info label="Ghi chú" value={transaction.note || "-"} />
          </section>
        </div>
      </section>
    </div>
  );
}

function Info({ label, value, tone }: { label: string; value: string | number; tone?: Tone }) {
  const toneClass = tone === "red" ? "text-red-700" : tone === "amber" ? "text-amber-700" : tone === "emerald" ? "text-emerald-700" : "text-slate-900";
  return <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs font-semibold text-slate-500">{label}</span><strong className={`mt-1 block break-words text-sm ${toneClass}`}>{value}</strong></div>;
}

function InventoryModal({ modal, products, sessionToken, branch, onClose }: { modal: Exclude<ModalState, { mode: "detail"; row: InventoryRow } | { mode: "transaction"; transaction: TransactionRow } | null>; products: InventoryRow[]; sessionToken: string; branch: BranchView; onClose: () => void }) {
  const title = modal.mode === "import" ? "Nhập kho" : modal.mode === "export" ? "Xuất kho" : "Điều chỉnh tồn";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4">
      <form action="/api/admin/inventory" method="post" className="grid w-full max-w-xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        <input type="hidden" name="sessionToken" value={sessionToken} />
        <input type="hidden" name="mode" value={modal.mode} />
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-lg font-semibold">{title}</h2><Button variant="outline" onClick={onClose}>Đóng</Button></div>
        <div className="grid gap-4 p-5">
          {modal.row ? <div className="rounded-lg bg-slate-50 p-3 text-sm"><span className="text-slate-500">Mã hàng đang chọn</span><strong className="mt-1 block">{modal.row.sku} - {modal.row.name}</strong><p className="mt-1 text-xs text-slate-500">Tồn {modal.row.quantity}{branch.multi ? ` (${branch.name}: ${modal.row.branchQuantity})` : ""} · Giữ {modal.row.reservedQuantity} · Khả dụng {availableOf(modal.row)}</p></div> : null}
          <Field label="Sản phẩm"><select className={inputClass} name="productId" defaultValue={modal.row?.productId || ""} required><option value="">Chọn sản phẩm</option>{products.map((item) => <option key={item.productId} value={item.productId}>{item.sku} - {item.name}</option>)}</select></Field>
          {modal.mode === "adjust" ? <Field label={branch.multi ? `Tồn thực tế tại ${branch.name}` : "Tồn thực tế"}><input className={inputClass} name="actualQuantity" type="number" min="0" defaultValue={modal.row?.branchQuantity || 0} required /></Field> : <Field label="Số lượng"><input className={inputClass} name="quantity" type="number" min="1" defaultValue={modal.suggestedQuantity || (modal.mode === "import" && modal.row ? suggestedImportQuantity(modal.row) : 1)} required /></Field>}
          <Field label="Ghi chú"><textarea className={textareaClass} name="note" rows={3} defaultValue={modal.suggestedNote || ""} placeholder={modal.mode === "export" ? "Lý do xuất kho" : "Ghi chú"} /></Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4"><Button variant="outline" onClick={onClose}>Huỷ</Button><Button type="submit">Lưu</Button></div>
      </form>
    </div>
  );
}

function RowButton({ label, icon, onClick }: { label: string; icon?: ReactNode; onClick: () => void }) {
  return <button type="button" className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50" onClick={onClick}>{icon}{label}</button>;
}

function SortableTh({ label, active, direction, onClick }: { label: string; active: boolean; direction: "asc" | "desc"; onClick: () => void }) {
  return <th className="px-4 py-3"><button className="inline-flex items-center gap-1 font-semibold" onClick={onClick}>{label}{active ? direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}</button></th>;
}

function toggleSort(nextKey: SortKey, sortKey: SortKey, sortDirection: "asc" | "desc", setSortKey: (key: SortKey) => void, setSortDirection: (direction: "asc" | "desc") => void) {
  if (nextKey === sortKey) setSortDirection(sortDirection === "asc" ? "desc" : "asc");
  else {
    setSortKey(nextKey);
    setSortDirection(nextKey === "updatedAt" ? "desc" : "asc");
  }
}

function compareInventory(left: InventoryRow, right: InventoryRow, key: SortKey, direction: "asc" | "desc") {
  const modifier = direction === "asc" ? 1 : -1;
  if (key === "updatedAt") return (new Date(left.updatedAt).getTime() - new Date(right.updatedAt).getTime()) * modifier;
  if (key === "available") return (availableOf(left) - availableOf(right)) * modifier;
  if (key === "value") return (left.quantity * left.costPrice - right.quantity * right.costPrice) * modifier;
  if (key === "quantity" || key === "reservedQuantity") return (left[key] - right[key]) * modifier;
  return String(left[key]).localeCompare(String(right[key]), "vi") * modifier;
}

function availableOf(row: InventoryRow) {
  return row.quantity - row.reservedQuantity;
}

function isStaleInventory(row: InventoryRow) {
  if (!row.lastTransactionAt) return false;
  if (row.quantity <= 0 && row.reservedQuantity <= 0) return false;
  return Date.now() - new Date(row.lastTransactionAt).getTime() > 30 * 24 * 60 * 60 * 1000;
}

function matchesStockFilter(row: InventoryRow, stockFilter: string) {
  const available = availableOf(row);
  if (stockFilter === "LOW") return row.quantity <= row.minStock;
  if (stockFilter === "OUT") return available <= 0;
  if (stockFilter === "RESERVED") return row.reservedQuantity > 0;
  if (stockFilter === "NEGATIVE") return available < 0;
  if (stockFilter === "STALE") return isStaleInventory(row);
  if (stockFilter === "NO_TRANSACTION") return !row.lastTransactionAt;
  return available > 0;
}

function suggestedImportQuantity(row: InventoryRow) {
  const available = availableOf(row);
  const target = Math.max(row.minStock * 2, row.minStock + 5);
  return Math.max(1, target - available);
}

function purchaseHref(row: InventoryRow, quantity: number) {
  const params = new URLSearchParams({ productId: row.productId, quantity: String(quantity), note: "Tạo từ cảnh báo tồn thấp" });
  return `/admin/purchases?${params.toString()}`;
}

function inventoryExportHref(query: string, stockFilter: string) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("search", query.trim());
  if (stockFilter) params.set("stock", stockFilter);
  const suffix = params.toString();
  return `/api/admin/inventory/export${suffix ? `?${suffix}` : ""}`;
}

function exportInventoryCsv(rows: InventoryRow[]) {
  const header = ["name", "sku", "category", "status", "quantity", "reservedQuantity", "available", "minStock", "costPrice", "salePrice", "inventoryValue", "lastTransactionAt", "updatedAt"];
  const body = rows.map((row) => [
    row.name,
    row.sku,
    row.categoryName || "",
    viStatus(row.status),
    row.quantity,
    row.reservedQuantity,
    availableOf(row),
    row.minStock,
    row.costPrice,
    row.salePrice,
    row.quantity * row.costPrice,
    row.lastTransactionAt ? dateText(row.lastTransactionAt) : "",
    dateText(row.updatedAt),
  ]);
  const csv = [header, ...body].map((line) => line.map(csvCell).join(",")).join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `shoponline-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function stockTone(row: InventoryRow): Tone {
  const available = availableOf(row);
  if (available <= 0) return "red";
  if (row.quantity <= row.minStock) return "amber";
  return "emerald";
}

function transactionTone(type: string): Tone {
  return ({ IMPORT: "emerald", EXPORT: "red", ADJUST: "blue", RETURN: "amber", TRANSFER_OUT: "slate", TRANSFER_IN: "blue", PRODUCTION: "amber" } as Record<string, Tone>)[type] || "slate";
}

function money(value: number) { return new Intl.NumberFormat("vi-VN").format(value || 0); }
function dateText(value: string) { return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)); }
function viType(type: string) { return ({ IMPORT: "Nhập", EXPORT: "Xuất", ADJUST: "Điều chỉnh", RETURN: "Hoàn", TRANSFER_OUT: "Chuyển đi", TRANSFER_IN: "Nhận chuyển", PRODUCTION: "Sản xuất" } as Record<string, string>)[type] || type; }
function viStatus(status: string) { return ({ ACTIVE: "Đang bán", DRAFT: "Nháp", HIDDEN: "Ẩn", ARCHIVED: "Lưu trữ" } as Record<string, string>)[status] || status; }
