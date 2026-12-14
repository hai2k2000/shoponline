import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { channelReport } from "@/server/services/kv-report-service";

export const dynamic = "force-dynamic";

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

export default async function ChannelReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/channels");
  await requireAdminPageFeature("store");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const { rows, totals } = await channelReport(prisma, filters.bounds, filters.branch);
  const share = (value: number) => (totals.netRevenue ? `${Math.round((value / totals.netRevenue) * 1000) / 10}%` : "0%");
  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Báo cáo / Kênh bán hàng" title="Báo cáo kênh bán hàng" description="So sánh bán tại quầy, website và đơn tạo ở trang quản trị: số hóa đơn, doanh thu, trả hàng và lợi nhuận gộp của từng kênh." />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {rows.slice(0, 4).map((row) => <StatCard key={row.key} label={row.label} value={money(row.netRevenue)} tone="blue" hint={`${row.orders} hóa đơn · ${share(row.netRevenue)} doanh thu thuần`} />)}
      </section>
      <ReportTable
        title="Theo kênh bán"
        fileName="bao-cao-kenh-ban.csv"
        emptyText="Chưa có hóa đơn trong khoảng thời gian này."
        columns={[{ label: "Kênh bán" }, { label: "Số HĐ", kind: "int" }, { label: "Doanh thu", kind: "money" }, { label: "Trả hàng", kind: "money" }, { label: "Doanh thu thuần", kind: "money" }, { label: "Tỷ trọng" }, { label: "Giá vốn", kind: "money" }, { label: "Lợi nhuận gộp", kind: "money" }]}
        rows={rows.map((row) => [row.label, row.orders, row.revenue, row.returns, row.netRevenue, share(row.netRevenue), row.cost, row.profit])}
        totals={["Tổng", totals.orders, totals.revenue, totals.returns, totals.netRevenue, totals.netRevenue ? "100%" : "0%", totals.cost, totals.profit]}
      />
    </AdminPage>
  );
}
