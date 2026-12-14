import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { stayReport } from "@/server/services/room-report-service";

export const dynamic = "force-dynamic";

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const date = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export default async function StayReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/stays");
  await requireAdminPageFeature("rooms");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const report = await stayReport(prisma, filters.bounds, filters.branch);
  const sum = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Báo cáo / Lưu trú" title="Báo cáo lưu trú" description={`Công suất phòng, doanh thu theo tòa nhà, hạng phòng và kênh đặt, từ ${date(report.from)} đến ${date(report.to)}. Doanh thu tính theo hóa đơn trả phòng; công suất tính theo đêm phòng đã bán (đặt ngày đêm, chưa hủy).`} />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Công suất phòng" value={`${report.occupancy}%`} hint={`${report.soldNights} / ${report.totalRooms * report.days} đêm phòng`} tone="emerald" />
        <StatCard label="Doanh thu lưu trú" value={money(report.revenue)} hint={`${report.stays} lượt trả phòng`} tone="blue" />
        <StatCard label="Giá bình quân mỗi đêm (ADR)" value={money(report.adr)} hint="Tiền phòng / đêm phòng đã bán" />
        <StatCard label="Doanh thu mỗi phòng sẵn có (RevPAR)" value={money(report.revpar)} hint="Tiền phòng / (số phòng × số ngày)" />
      </section>
      {report.byBuilding.length ? (
        <ReportTable
          title="Theo tòa nhà"
          fileName="bao-cao-luu-tru-toa-nha.csv"
          emptyText="Chưa có số liệu."
          columns={[{ label: "Tòa nhà" }, { label: "Số phòng", kind: "int" }, { label: "Đêm đã bán", kind: "int" }, { label: "Công suất %" }, { label: "Lượt trả phòng", kind: "int" }, { label: "Tiền phòng", kind: "money" }, { label: "Dịch vụ", kind: "money" }, { label: "Doanh thu", kind: "money" }]}
          rows={report.byBuilding.map((row) => [row.name, row.rooms, row.sold, `${row.occupancy}%`, row.stays, row.room, row.service, row.total])}
          totals={["Tổng", report.totalRooms, report.soldNights, `${report.occupancy}%`, report.stays, sum(report.byBuilding, (row) => row.room), sum(report.byBuilding, (row) => row.service), sum(report.byBuilding, (row) => row.total)]}
        />
      ) : null}
      <ReportTable
        title="Theo hạng phòng"
        fileName="bao-cao-luu-tru-hang-phong.csv"
        emptyText="Chưa có hạng phòng."
        columns={[{ label: "Hạng phòng" }, { label: "Số phòng", kind: "int" }, { label: "Đêm đã bán", kind: "int" }, { label: "Công suất %" }, { label: "Lượt trả phòng", kind: "int" }, { label: "Tiền phòng", kind: "money" }, { label: "Dịch vụ", kind: "money" }, { label: "Doanh thu", kind: "money" }]}
        rows={report.byType.map((row) => [row.name, row.rooms, row.sold, `${row.occupancy}%`, row.stays, row.room, row.service, row.total])}
        totals={["Tổng", report.totalRooms, report.soldNights, `${report.occupancy}%`, report.stays, sum(report.byType, (row) => row.room), sum(report.byType, (row) => row.service), report.revenue]}
      />
      <ReportTable
        title="Theo kênh đặt phòng"
        fileName="bao-cao-luu-tru-kenh.csv"
        emptyText="Chưa có đặt phòng trong khoảng này."
        columns={[{ label: "Kênh" }, { label: "Đặt mới", kind: "int" }, { label: "Hủy", kind: "int" }, { label: "Không đến", kind: "int" }, { label: "Lượt trả phòng", kind: "int" }, { label: "Doanh thu", kind: "money" }]}
        rows={report.byChannel.map((row) => [row.channel, row.booked, row.cancelled, row.noShow, row.stays, row.total])}
        totals={["Tổng", sum(report.byChannel, (row) => row.booked), sum(report.byChannel, (row) => row.cancelled), sum(report.byChannel, (row) => row.noShow), report.stays, report.revenue]}
      />
      <ReportTable
        title="Công suất theo ngày"
        fileName="bao-cao-luu-tru-theo-ngay.csv"
        emptyText="Không có ngày nào."
        columns={[{ label: "Ngày" }, { label: "Phòng có khách qua đêm", kind: "int" }, { label: "Công suất %" }]}
        rows={report.daily.map((row) => [date(row.date), row.sold, `${row.occupancy}%`])}
      />
    </AdminPage>
  );
}
