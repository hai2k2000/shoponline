import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { ReportViewSelect } from "@/components/admin/ReportViewSelect";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { STOCK_STATUS_LABELS, stockHealthReport, variantReport, type StockHealthRow, type VariantMatrix } from "@/server/services/fashion-report-service";

export const dynamic = "force-dynamic";

type Params = ReportParams & { parent?: string; days?: string; status?: string; max?: string };

const VIEWS = [
  { value: "variants", label: "Bán và tồn theo Màu / Size" },
  { value: "slow", label: "Hàng chậm bán" },
  { value: "forecast", label: "Dự kiến hết hàng" },
];
const DAY_OPTIONS = ["7", "14", "30", "60", "90"].map((value) => ({ value, label: `${value} ngày gần nhất` }));
const STATUS_OPTIONS = [
  { value: "alert", label: "Tất cả cảnh báo" },
  { value: "OUT", label: "Hết hàng" },
  { value: "LOW", label: "Dưới định mức tồn" },
  { value: "SOON", label: "Sắp hết (dưới 7 ngày)" },
  { value: "OVER", label: "Vượt định mức tồn" },
  { value: "all", label: "Tất cả hàng hóa" },
];
const STATUS_ORDER: StockHealthRow["status"][] = ["OUT", "LOW", "SOON", "OVER", "OK"];
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const day = (value: Date | null) => (value ? value.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa bán");

function matrixTable(title: string, fileName: string, matrix: VariantMatrix, values: number[][]) {
  const rowTotals = values.map((row) => row.reduce((sum, value) => sum + value, 0));
  const colTotals = matrix.cols.map((_, c) => values.reduce((sum, row) => sum + row[c], 0));
  return (
    <ReportTable
      title={title}
      fileName={fileName}
      emptyText="Hàng này chưa có biến thể."
      columns={[{ label: matrix.colKey ? `${matrix.rowKey} \\ ${matrix.colKey}` : matrix.rowKey }, ...matrix.cols.map((label) => ({ label, kind: "int" as const })), { label: "Tổng", kind: "int" }]}
      rows={matrix.rows.map((label, r) => [label, ...values[r], rowTotals[r]])}
      totals={["Tổng", ...colTotals, rowTotals.reduce((sum, value) => sum + value, 0)]}
    />
  );
}

export default async function FashionReportPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/fashion");
  await requireAdminPageFeature("variants");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const view = VIEWS.some((item) => item.value === params.view) ? params.view! : "variants";
  const branchOptions = branches.map((item) => ({ id: item.id, name: item.name }));
  const days = DAY_OPTIONS.some((item) => item.value === params.days) ? Number(params.days) : 30;
  const pageHeader = <PageHeader eyebrow="Admin / Báo cáo / Thời trang" title="Báo cáo thời trang" description="Bán chạy và tồn theo Màu / Size, hàng chậm bán, dự kiến ngày hết hàng. Số lượng bán đã trừ hàng bị trả." />;

  if (view === "variants") {
    const report = await variantReport(prisma, filters.bounds, filters.branch, params.parent || null);
    const selected = report.selected;
    return (
      <AdminPage>
        {pageHeader}
        <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
          <ReportViewSelect label="Mối quan tâm" value={view} options={VIEWS} />
          <BranchSelect branches={branchOptions} value={filters.branch || ""} />
          {report.parents.length ? <ReportViewSelect label="Hàng hóa" name="parent" value={selected?.id || ""} options={report.parents.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name}` }))} /> : null}
        </RangeFilter>
        {selected ? (
          <>
            <section className="grid gap-4 md:grid-cols-2">
              <StatCard label="Số lượng bán" hint={`${selected.sku} · ${selected.name}`} value={selected.matrix.sold.flat().reduce((sum, value) => sum + value, 0)} tone="emerald" />
              <StatCard label="Tồn kho" value={selected.matrix.stock.flat().reduce((sum, value) => sum + value, 0)} tone="blue" />
            </section>
            {matrixTable(`Số lượng bán theo ${selected.matrix.rowKey}${selected.matrix.colKey ? ` × ${selected.matrix.colKey}` : ""}`, "bao-cao-thoi-trang-ban.csv", selected.matrix, selected.matrix.sold)}
            {matrixTable(`Tồn kho theo ${selected.matrix.rowKey}${selected.matrix.colKey ? ` × ${selected.matrix.colKey}` : ""}`, "bao-cao-thoi-trang-ton.csv", selected.matrix, selected.matrix.stock)}
          </>
        ) : null}
        <ReportTable
          title="Hàng có biến thể bán chạy"
          fileName="bao-cao-thoi-trang-ban-chay.csv"
          searchable
          emptyText="Chưa có hàng hóa nào có biến thể Màu / Size."
          columns={[{ label: "Mã hàng" }, { label: "Tên hàng" }, { label: "Số biến thể", kind: "int" }, { label: "SL bán", kind: "int" }, { label: "Tồn kho", kind: "int" }]}
          rows={report.parents.map((row) => [row.sku, row.name, row.variants, row.sold, row.stock])}
          totals={["Tổng", `${report.parents.length} mặt hàng`, report.parents.reduce((sum, row) => sum + row.variants, 0), report.parents.reduce((sum, row) => sum + row.sold, 0), report.parents.reduce((sum, row) => sum + row.stock, 0)]}
        />
      </AdminPage>
    );
  }

  const rows = await stockHealthReport(prisma, filters.branch, days);
  const form = (
    <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <ReportViewSelect label="Mối quan tâm" value={view} options={VIEWS} />
      <ReportViewSelect label="Tính theo" name="days" value={String(days)} options={DAY_OPTIONS} />
      {view === "slow" ? (
        <label className="grid gap-1 text-xs font-semibold text-slate-600">Bán không quá (số lượng)
          <input type="number" name="max" min={0} defaultValue={params.max || "0"} className="h-10 w-28 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400" />
        </label>
      ) : (
        <ReportViewSelect label="Cảnh báo" name="status" value={STATUS_OPTIONS.some((item) => item.value === params.status) ? params.status! : "alert"} options={STATUS_OPTIONS} />
      )}
      <BranchSelect branches={branchOptions} value={filters.branch || ""} />
      <button type="submit" className="h-10 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">Xem</button>
    </form>
  );

  if (view === "slow") {
    const max = Math.max(0, Math.floor(Number(params.max) || 0));
    const slow = rows.filter((row) => row.stock > 0 && row.sold <= max).sort((left, right) => right.stockValue - left.stockValue);
    const value = slow.reduce((sum, row) => sum + row.stockValue, 0);
    return (
      <AdminPage>
        {pageHeader}
        {form}
        <section className="grid gap-4 md:grid-cols-3">
          <StatCard label="Mặt hàng chậm bán" value={slow.length} hint={`Bán không quá ${max} trong ${days} ngày`} tone="amber" />
          <StatCard label="Số lượng tồn" value={slow.reduce((sum, row) => sum + row.stock, 0)} />
          <StatCard label="Giá trị tồn (giá vốn)" value={money(value)} tone="red" />
        </section>
        <ReportTable
          title="Hàng chậm bán"
          fileName="bao-cao-hang-cham-ban.csv"
          searchable
          emptyText="Không có hàng tồn nào bán chậm trong khoảng này."
          columns={[{ label: "Mã hàng" }, { label: "Tên hàng" }, { label: "ĐVT" }, { label: "Tồn kho", kind: "int" }, { label: "Giá trị tồn", kind: "money" }, { label: `SL bán ${days} ngày`, kind: "int" }, { label: "Ngày bán gần nhất" }]}
          rows={slow.map((row) => [row.sku, row.name, row.unit, row.stock, row.stockValue, row.sold, day(row.lastSoldAt)])}
          totals={["Tổng", `${slow.length} mặt hàng`, "", slow.reduce((sum, row) => sum + row.stock, 0), value, slow.reduce((sum, row) => sum + row.sold, 0), ""]}
        />
      </AdminPage>
    );
  }

  const status = STATUS_OPTIONS.some((item) => item.value === params.status) ? params.status! : "alert";
  const counts = (key: StockHealthRow["status"]) => rows.filter((row) => row.status === key).length;
  const shown = rows
    .filter((row) => (status === "all" ? true : status === "alert" ? row.status !== "OK" : row.status === status))
    .sort((left, right) => STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status) || (left.daysLeft ?? Infinity) - (right.daysLeft ?? Infinity) || left.stock - right.stock);
  return (
    <AdminPage>
      {pageHeader}
      {form}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Hết hàng" value={counts("OUT")} tone="red" />
        <StatCard label="Dưới định mức tồn" value={counts("LOW")} tone="amber" />
        <StatCard label="Sắp hết (dưới 7 ngày)" value={counts("SOON")} tone="amber" />
        <StatCard label="Vượt định mức tồn" value={counts("OVER")} tone="blue" />
      </section>
      <ReportTable
        title="Dự kiến hết hàng"
        fileName="bao-cao-du-kien-het-hang.csv"
        searchable
        emptyText="Không có hàng hóa nào cần cảnh báo."
        columns={[{ label: "Mã hàng" }, { label: "Tên hàng" }, { label: "ĐVT" }, { label: "Tồn kho", kind: "int" }, { label: "Định mức tồn" }, { label: `SL bán ${days} ngày`, kind: "int" }, { label: "Bán TB/ngày" }, { label: "Còn đủ (ngày)" }, { label: "Dự kiến hết hàng" }, { label: "Tình trạng" }]}
        rows={shown.map((row) => [
          row.sku,
          row.name,
          row.unit,
          row.stock,
          `${row.minStock} - ${row.maxStock ?? "∞"}`,
          row.sold,
          row.perDay.toLocaleString("vi-VN", { maximumFractionDigits: 2 }),
          row.daysLeft === null ? "Chưa bán" : String(Math.floor(row.daysLeft)),
          row.stock <= 0 ? "Đã hết" : row.outDate ? day(row.outDate) : "Chưa bán",
          STOCK_STATUS_LABELS[row.status],
        ])}
      />
    </AdminPage>
  );
}
