import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { ReportViewSelect } from "@/components/admin/ReportViewSelect";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { debtLedgerReport, supplierGoodsReport, supplierPurchaseReport } from "@/server/services/partner-report-service";

export const dynamic = "force-dynamic";

const VIEWS = [
  { value: "purchases", label: "Nhập hàng" },
  { value: "debt", label: "Công nợ" },
  { value: "goods", label: "Hàng nhập theo NCC" },
];
const DESCRIPTIONS: Record<string, string> = {
  purchases: "Số phiếu nhập và giá trị nhập hàng (theo ngày nhập kho), trả hàng nhập và giá trị nhập thuần theo từng nhà cung cấp.",
  debt: "Nợ đầu kỳ, ghi nợ khi nhập hàng, đã trả NCC, điều chỉnh và nợ cuối kỳ. Công nợ tính cho cả cửa hàng, không theo chi nhánh.",
  goods: "Số lượng và giá trị từng mặt hàng đã nhập của mỗi nhà cung cấp, trừ hàng đã trả lại NCC.",
};
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

/** Báo cáo nhà cung cấp: nhập hàng, công nợ, hàng nhập theo NCC. */
export default async function SupplierReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/suppliers");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const view = params.view === "debt" || params.view === "goods" ? params.view : "purchases";
  const header = (
    <>
      <PageHeader eyebrow="Admin / Báo cáo / Nhà cung cấp" title="Báo cáo nhà cung cấp" description={DESCRIPTIONS[view]} />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <ReportViewSelect label="Mối quan tâm" value={view} options={VIEWS} />
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
    </>
  );

  if (view === "debt") {
    const rows = await debtLedgerReport(prisma, filters.bounds, "SUPPLIER");
    const total = rows.reduce((sum, row) => ({ opening: sum.opening + row.opening, added: sum.added + row.added, paid: sum.paid + row.paid, adjusted: sum.adjusted + row.adjusted, closing: sum.closing + row.closing }), { opening: 0, added: 0, paid: 0, adjusted: 0, closing: 0 });
    return (
      <AdminPage>
        {header}
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Nợ đầu kỳ" value={money(total.opening)} />
          <StatCard label="Ghi nợ trong kỳ" value={money(total.added)} tone="amber" />
          <StatCard label="Đã trả NCC" value={money(total.paid)} tone="emerald" hint={total.adjusted ? `Điều chỉnh ${money(total.adjusted)}` : undefined} />
          <StatCard label="Nợ cuối kỳ" value={money(total.closing)} tone="blue" hint={`${rows.filter((row) => row.closing > 0).length} NCC còn nợ`} />
        </section>
        <ReportTable
          title="Công nợ nhà cung cấp"
          fileName="bao-cao-cong-no-nha-cung-cap.csv"
          searchable
          emptyText="Không có công nợ nhà cung cấp trong kỳ."
          columns={[{ label: "Nhà cung cấp" }, { label: "Điện thoại" }, { label: "Nợ đầu kỳ", kind: "money" }, { label: "Ghi nợ", kind: "money" }, { label: "Đã trả", kind: "money" }, { label: "Điều chỉnh", kind: "money" }, { label: "Nợ cuối kỳ", kind: "money" }]}
          rows={rows.map((row) => [row.name, row.phone, row.opening, row.added, row.paid, row.adjusted, row.closing])}
          totals={["Tổng", `${rows.length} NCC`, total.opening, total.added, total.paid, total.adjusted, total.closing]}
        />
      </AdminPage>
    );
  }

  if (view === "goods") {
    const rows = await supplierGoodsReport(prisma, filters.bounds, filters.branch);
    const total = rows.reduce((sum, row) => ({ quantity: sum.quantity + row.quantity, returned: sum.returned + row.returnedQuantity, value: sum.value + row.value, returnedValue: sum.returnedValue + row.returnedValue, net: sum.net + row.netValue }), { quantity: 0, returned: 0, value: 0, returnedValue: 0, net: 0 });
    return (
      <AdminPage>
        {header}
        <section className="grid gap-4 md:grid-cols-3">
          <StatCard label="Số lượng nhập" value={total.quantity} />
          <StatCard label="Số lượng trả NCC" value={total.returned} tone="amber" />
          <StatCard label="Giá trị nhập thuần" value={money(total.net)} tone="emerald" />
        </section>
        <ReportTable
          title="Hàng nhập theo NCC"
          fileName="bao-cao-hang-nhap-theo-ncc.csv"
          searchable
          emptyText="Chưa có hàng nhập trong khoảng thời gian này."
          columns={[{ label: "Nhà cung cấp" }, { label: "Mã hàng" }, { label: "Tên hàng" }, { label: "SL nhập", kind: "int" }, { label: "SL trả", kind: "int" }, { label: "Giá trị nhập", kind: "money" }, { label: "Giá trị trả", kind: "money" }, { label: "Thuần", kind: "money" }]}
          rows={rows.map((row) => [row.partner, row.sku, row.product, row.quantity, row.returnedQuantity, row.value, row.returnedValue, row.netValue])}
          totals={["Tổng", "", `${rows.length} dòng`, total.quantity, total.returned, total.value, total.returnedValue, total.net]}
        />
      </AdminPage>
    );
  }

  const rows = await supplierPurchaseReport(prisma, filters.bounds, filters.branch);
  const total = rows.reduce((sum, row) => ({ receipts: sum.receipts + row.receipts, value: sum.value + row.purchaseValue, returns: sum.returns + row.returnValue, net: sum.net + row.netValue }), { receipts: 0, value: 0, returns: 0, net: 0 });
  return (
    <AdminPage>
      {header}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Phiếu nhập" value={total.receipts} hint={`${rows.length} nhà cung cấp`} />
        <StatCard label="Giá trị nhập" value={money(total.value)} />
        <StatCard label="Trả hàng nhập" value={money(total.returns)} tone="amber" />
        <StatCard label="Nhập thuần" value={money(total.net)} tone="emerald" />
      </section>
      <ReportTable
        title="Nhập hàng theo NCC"
        fileName="bao-cao-nha-cung-cap-nhap-hang.csv"
        searchable
        emptyText="Chưa có phiếu nhập trong khoảng thời gian này."
        columns={[{ label: "Nhà cung cấp" }, { label: "Điện thoại" }, { label: "Phiếu nhập", kind: "int" }, { label: "Giá trị nhập", kind: "money" }, { label: "Phiếu trả", kind: "int" }, { label: "Giá trị trả", kind: "money" }, { label: "Nhập thuần", kind: "money" }]}
        rows={rows.map((row) => [row.name, row.phone, row.receipts, row.purchaseValue, row.returnDocs, row.returnValue, row.netValue])}
        totals={["Tổng", `${rows.length} NCC`, total.receipts, total.value, rows.reduce((sum, row) => sum + row.returnDocs, 0), total.returns, total.net]}
      />
    </AdminPage>
  );
}
