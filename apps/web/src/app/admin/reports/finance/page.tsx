import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { financeReport } from "@/server/services/kv-report-service";

export const dynamic = "force-dynamic";

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

export default async function FinanceReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/finance");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const report = await financeReport(prisma, filters.bounds, filters.branch);
  const total = (key: string) => report.lines.find((line) => line.key === key)?.total || 0;
  const monthLabel = (month: string) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`;
  const columns = [{ label: "Chỉ tiêu" }, ...report.columns.map((month) => ({ label: monthLabel(month), kind: "money" as const })), ...(report.columns.length > 1 ? [{ label: "Tổng", kind: "money" as const }] : [])];
  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Báo cáo / Tài chính" title="Báo cáo tài chính" description="Kết quả hoạt động kinh doanh theo tháng: doanh thu, giảm trừ, giá vốn, chi phí (gồm xuất hủy, xuất dùng nội bộ, kiểm kho thiếu theo giá vốn) và thu nhập khác. Phiếu chi trả nhà cung cấp và rút vốn không tính là chi phí." />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
      {report.branchFiltered ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Đang xem một chi nhánh: mục Chi phí chung (không gắn chi nhánh) không được tính.</p> : null}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Doanh thu thuần" value={money(total("netRevenue"))} tone="blue" />
        <StatCard label="Lợi nhuận gộp" value={money(total("grossProfit"))} tone={total("grossProfit") >= 0 ? "emerald" : "red"} />
        <StatCard label="Chi phí" value={money(total("costs"))} tone="amber" />
        <StatCard label="Lợi nhuận thuần" value={money(total("netProfit"))} tone={total("netProfit") >= 0 ? "emerald" : "red"} />
      </section>
      <ReportTable
        title="Kết quả hoạt động kinh doanh"
        fileName="bao-cao-ket-qua-kinh-doanh.csv"
        emptyText="Chưa có phát sinh trong khoảng thời gian này."
        columns={columns}
        rows={report.columns.length ? report.lines.map((line) => [line.label, ...line.values, ...(report.columns.length > 1 ? [line.total] : [])]) : []}
        strongRows={report.lines.flatMap((line, index) => (line.strong ? [index] : []))}
        indentRows={report.lines.flatMap((line, index) => (line.level === 1 ? [index] : []))}
      />
    </AdminPage>
  );
}
