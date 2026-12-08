import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { ReportViewSelect } from "@/components/admin/ReportViewSelect";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { salesReport, type SalesGroup } from "@/server/services/kv-report-service";

export const dynamic = "force-dynamic";

const VIEWS: Array<{ value: SalesGroup; label: string }> = [
  { value: "day", label: "Theo ngày" },
  { value: "hour", label: "Theo giờ trong ngày" },
  { value: "weekday", label: "Theo thứ trong tuần" },
];
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

export default async function SalesReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/sales");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const view = (VIEWS.some((item) => item.value === params.view) ? params.view : "day") as SalesGroup;
  const { rows, totals } = await salesReport(prisma, filters.bounds, filters.branch, view);
  const margin = totals.netRevenue ? Math.round((totals.profit / totals.netRevenue) * 100) : 0;
  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Báo cáo / Bán hàng" title="Báo cáo bán hàng" description="Doanh thu, trả hàng, giá vốn và lợi nhuận gộp theo thời gian. Hóa đơn là đơn đã hoàn thành (kể cả đơn sau đó trả hàng); doanh thu là tiền hàng trừ giảm giá, không gồm phí giao; trả hàng tính theo ngày hoàn tiền." />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <ReportViewSelect label="Hiển thị" value={view} options={VIEWS} />
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Số hóa đơn" value={totals.orders} />
        <StatCard label="Doanh thu" value={money(totals.revenue)} tone="emerald" />
        <StatCard label="Trả hàng" value={money(totals.returns)} tone={totals.returns ? "amber" : "slate"} />
        <StatCard label="Doanh thu thuần" value={money(totals.netRevenue)} tone="blue" />
        <StatCard label="Lợi nhuận gộp" value={money(totals.profit)} tone={totals.profit >= 0 ? "emerald" : "red"} hint={`Biên lợi nhuận ${margin}%`} />
      </section>
      <ReportTable
        title={VIEWS.find((item) => item.value === view)!.label}
        fileName={`bao-cao-ban-hang-${view}.csv`}
        emptyText="Chưa có hóa đơn trong khoảng thời gian này."
        columns={[{ label: view === "day" ? "Ngày" : view === "hour" ? "Khung giờ" : "Thứ" }, { label: "Số HĐ", kind: "int" }, { label: "Doanh thu", kind: "money" }, { label: "Trả hàng", kind: "money" }, { label: "Doanh thu thuần", kind: "money" }, { label: "Giá vốn", kind: "money" }, { label: "Lợi nhuận gộp", kind: "money" }]}
        rows={rows.map((row) => [row.label, row.orders, row.revenue, row.returns, row.netRevenue, row.cost, row.profit])}
        totals={["Tổng", totals.orders, totals.revenue, totals.returns, totals.netRevenue, totals.cost, totals.profit]}
      />
    </AdminPage>
  );
}
