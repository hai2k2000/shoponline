import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { AdminPage, PageHeader } from "@/components/admin/ui";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { promotionReport } from "@/server/services/promotion-report-service";
export const dynamic = "force-dynamic";
export default async function PromotionReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/promotions");
  const { branches } = await currentBranch(user);
  const filters = reportFilters(await searchParams, branches);
  const rows = await promotionReport(prisma, filters.bounds, filters.branch);
  return <AdminPage><PageHeader eyebrow="Admin / Báo cáo / Khuyến mại" title="Báo cáo khuyến mại" description="Đơn hoàn tất trong kỳ. Tiền giảm gồm giá trị quà tặng. Một hóa đơn dùng nhiều chương trình được tính vào từng chương trình." /><RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}><BranchSelect branches={branches.map(b => ({ id: b.id, name: b.name }))} value={filters.branch || ""} /></RangeFilter><ReportTable searchable title="Theo chương trình" fileName="bao-cao-khuyen-mai.csv" emptyText="Chưa có hóa đơn dùng khuyến mại trong kỳ." columns={[{ label: "Chương trình" }, { label: "Số hóa đơn", kind: "int" }, { label: "Doanh thu", kind: "money" }, { label: "Tổng tiền giảm / quà tặng", kind: "money" }]} rows={rows.map(r => [r.name, r.orders, r.revenue, r.discount])} /></AdminPage>;
}
