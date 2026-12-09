import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { ReportViewSelect } from "@/components/admin/ReportViewSelect";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { customerGoodsReport, customerSalesReport, debtLedgerReport } from "@/server/services/partner-report-service";

export const dynamic = "force-dynamic";

const VIEWS = [
  { value: "sales", label: "Bán hàng" },
  { value: "debt", label: "Công nợ" },
  { value: "goods", label: "Hàng bán theo khách" },
];
const DESCRIPTIONS: Record<string, string> = {
  sales: "Số hóa đơn, doanh thu (sau giảm giá hóa đơn), tiền trả hàng và doanh thu thuần theo từng khách hàng.",
  debt: "Nợ đầu kỳ, ghi nợ, khách trả nợ, điều chỉnh (nhập tay hoặc đóng công nợ) và nợ cuối kỳ. Công nợ tính cho cả cửa hàng, không theo chi nhánh.",
  goods: "Số lượng và tiền hàng từng khách đã mua, trừ hàng khách trả lại.",
};
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

/** Báo cáo khách hàng: bán hàng, công nợ, hàng bán theo khách. */
export default async function CustomerReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/customers");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const view = params.view === "debt" || params.view === "goods" ? params.view : "sales";
  const header = (
    <>
      <PageHeader eyebrow="Admin / Báo cáo / Khách hàng" title="Báo cáo khách hàng" description={DESCRIPTIONS[view]} />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <ReportViewSelect label="Mối quan tâm" value={view} options={VIEWS} />
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
    </>
  );

  if (view === "debt") {
    const rows = await debtLedgerReport(prisma, filters.bounds, "CUSTOMER");
    const total = rows.reduce((sum, row) => ({ opening: sum.opening + row.opening, added: sum.added + row.added, paid: sum.paid + row.paid, adjusted: sum.adjusted + row.adjusted, closing: sum.closing + row.closing }), { opening: 0, added: 0, paid: 0, adjusted: 0, closing: 0 });
    return (
      <AdminPage>
        {header}
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Nợ đầu kỳ" value={money(total.opening)} />
          <StatCard label="Ghi nợ trong kỳ" value={money(total.added)} tone="amber" />
          <StatCard label="Khách đã trả" value={money(total.paid)} tone="emerald" hint={total.adjusted ? `Điều chỉnh ${money(total.adjusted)}` : undefined} />
          <StatCard label="Nợ cuối kỳ" value={money(total.closing)} tone="blue" hint={`${rows.filter((row) => row.closing > 0).length} khách còn nợ`} />
        </section>
        <ReportTable
          title="Công nợ khách hàng"
          fileName="bao-cao-cong-no-khach-hang.csv"
          searchable
          emptyText="Không có công nợ khách hàng trong kỳ."
          columns={[{ label: "Khách hàng" }, { label: "Điện thoại" }, { label: "Nợ đầu kỳ", kind: "money" }, { label: "Ghi nợ", kind: "money" }, { label: "Đã trả", kind: "money" }, { label: "Điều chỉnh", kind: "money" }, { label: "Nợ cuối kỳ", kind: "money" }]}
          rows={rows.map((row) => [row.name, row.phone, row.opening, row.added, row.paid, row.adjusted, row.closing])}
          totals={["Tổng", `${rows.length} khách`, total.opening, total.added, total.paid, total.adjusted, total.closing]}
        />
      </AdminPage>
    );
  }

  if (view === "goods") {
    const rows = await customerGoodsReport(prisma, filters.bounds, filters.branch);
    const total = rows.reduce((sum, row) => ({ quantity: sum.quantity + row.quantity, returned: sum.returned + row.returnedQuantity, net: sum.net + row.netValue }), { quantity: 0, returned: 0, net: 0 });
    return (
      <AdminPage>
        {header}
        <section className="grid gap-4 md:grid-cols-3">
          <StatCard label="Số lượng mua" value={total.quantity} />
          <StatCard label="Số lượng trả" value={total.returned} tone="amber" />
          <StatCard label="Tiền hàng thuần" value={money(total.net)} tone="emerald" />
        </section>
        <ReportTable
          title="Hàng bán theo khách"
          fileName="bao-cao-hang-ban-theo-khach.csv"
          searchable
          emptyText="Chưa có hàng bán trong khoảng thời gian này."
          columns={[{ label: "Khách hàng" }, { label: "Mã hàng" }, { label: "Tên hàng" }, { label: "SL mua", kind: "int" }, { label: "SL trả", kind: "int" }, { label: "Tiền hàng", kind: "money" }, { label: "Tiền trả", kind: "money" }, { label: "Thuần", kind: "money" }]}
          rows={rows.map((row) => [row.partner, row.sku, row.product, row.quantity, row.returnedQuantity, row.value, row.returnedValue, row.netValue])}
          totals={["Tổng", "", `${rows.length} dòng`, total.quantity, total.returned, rows.reduce((sum, row) => sum + row.value, 0), rows.reduce((sum, row) => sum + row.returnedValue, 0), total.net]}
        />
      </AdminPage>
    );
  }

  const rows = await customerSalesReport(prisma, filters.bounds, filters.branch);
  const total = rows.reduce((sum, row) => ({ orders: sum.orders + row.orders, revenue: sum.revenue + row.revenue, returns: sum.returns + row.returns, net: sum.net + row.netRevenue }), { orders: 0, revenue: 0, returns: 0, net: 0 });
  return (
    <AdminPage>
      {header}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Khách mua hàng" value={rows.filter((row) => row.customerId).length} hint={rows.some((row) => !row.customerId) ? "Chưa tính khách lẻ" : undefined} />
        <StatCard label="Hóa đơn" value={total.orders} />
        <StatCard label="Trả hàng" value={money(total.returns)} tone="amber" />
        <StatCard label="Doanh thu thuần" value={money(total.net)} tone="emerald" />
      </section>
      <ReportTable
        title="Bán hàng theo khách"
        fileName="bao-cao-khach-hang-ban-hang.csv"
        searchable
        emptyText="Chưa có hóa đơn trong khoảng thời gian này."
        columns={[{ label: "Khách hàng" }, { label: "Điện thoại" }, { label: "Số hóa đơn", kind: "int" }, { label: "Doanh thu", kind: "money" }, { label: "Trả hàng", kind: "money" }, { label: "Doanh thu thuần", kind: "money" }]}
        rows={rows.map((row) => [row.name, row.phone, row.orders, row.revenue, row.returns, row.netRevenue])}
        totals={["Tổng", `${rows.length} khách`, total.orders, total.revenue, total.returns, total.net]}
      />
    </AdminPage>
  );
}
