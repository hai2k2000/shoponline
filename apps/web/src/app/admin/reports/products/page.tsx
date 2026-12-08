import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { ReportViewSelect } from "@/components/admin/ReportViewSelect";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";
import { productSalesReport, stockMovementReport } from "@/server/services/kv-report-service";

export const dynamic = "force-dynamic";

const VIEWS = [
  { value: "sales", label: "Bán hàng" },
  { value: "stock", label: "Xuất nhập tồn" },
];
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

export default async function ProductReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/products");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches);
  const view = params.view === "stock" ? "stock" : "sales";
  const branchOptions = branches.map((item) => ({ id: item.id, name: item.name }));
  const header = (
    <>
      <PageHeader eyebrow="Admin / Báo cáo / Hàng hóa" title="Báo cáo hàng hóa" description={view === "sales" ? "Số lượng bán, hàng bị trả, doanh thu (đã phân bổ giảm giá hóa đơn), giá vốn và lợi nhuận theo từng mặt hàng." : "Tồn đầu kỳ, nhập, xuất và tồn cuối kỳ theo giao dịch kho. Giá trị tính theo giá vốn hiện tại. Khi chọn một chi nhánh, chuyển hàng được tính là nhập/xuất của chi nhánh đó."} />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <ReportViewSelect label="Mối quan tâm" value={view} options={VIEWS} />
        <BranchSelect branches={branchOptions} value={filters.branch || ""} />
      </RangeFilter>
    </>
  );

  if (view === "stock") {
    const rows = await stockMovementReport(prisma, filters.bounds, filters.branch);
    const total = rows.reduce((sum, row) => ({ opening: sum.opening + row.opening, inQuantity: sum.inQuantity + row.inQuantity, outQuantity: sum.outQuantity + row.outQuantity, closing: sum.closing + row.closing, openingValue: sum.openingValue + row.openingValue, closingValue: sum.closingValue + row.closingValue }), { opening: 0, inQuantity: 0, outQuantity: 0, closing: 0, openingValue: 0, closingValue: 0 });
    return (
      <AdminPage>
        {header}
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Tồn đầu kỳ" value={total.opening} hint={`Giá trị ${money(total.openingValue)}`} />
          <StatCard label="Nhập trong kỳ" value={total.inQuantity} tone="emerald" />
          <StatCard label="Xuất trong kỳ" value={total.outQuantity} tone="amber" />
          <StatCard label="Tồn cuối kỳ" value={total.closing} tone="blue" hint={`Giá trị ${money(total.closingValue)}`} />
        </section>
        <ReportTable
          title="Xuất nhập tồn"
          fileName="bao-cao-xuat-nhap-ton.csv"
          searchable
          emptyText="Không có hàng hóa có tồn hoặc phát sinh trong kỳ."
          columns={[{ label: "Mã hàng" }, { label: "Tên hàng" }, { label: "Tồn đầu kỳ", kind: "int" }, { label: "Giá trị đầu kỳ", kind: "money" }, { label: "SL nhập", kind: "int" }, { label: "SL xuất", kind: "int" }, { label: "Tồn cuối kỳ", kind: "int" }, { label: "Giá trị cuối kỳ", kind: "money" }]}
          rows={rows.map((row) => [row.sku, row.name, row.opening, row.openingValue, row.inQuantity, row.outQuantity, row.closing, row.closingValue])}
          totals={["Tổng", `${rows.length} mặt hàng`, total.opening, total.openingValue, total.inQuantity, total.outQuantity, total.closing, total.closingValue]}
        />
      </AdminPage>
    );
  }

  const rows = await productSalesReport(prisma, filters.bounds, filters.branch);
  const total = rows.reduce((sum, row) => ({ quantity: sum.quantity + row.quantity, returned: sum.returned + row.returnedQuantity, revenue: sum.revenue + row.revenue, cost: sum.cost + row.cost, profit: sum.profit + row.profit }), { quantity: 0, returned: 0, revenue: 0, cost: 0, profit: 0 });
  return (
    <AdminPage>
      {header}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Mặt hàng bán ra" value={rows.length} />
        <StatCard label="Số lượng bán" value={total.quantity} hint={`${total.returned} bị trả lại`} />
        <StatCard label="Doanh thu" value={money(total.revenue)} tone="emerald" />
        <StatCard label="Lợi nhuận" value={money(total.profit)} tone={total.profit >= 0 ? "emerald" : "red"} />
      </section>
      <ReportTable
        title="Hàng hóa bán ra"
        fileName="bao-cao-hang-hoa-ban-hang.csv"
        searchable
        emptyText="Chưa có hàng bán ra trong khoảng thời gian này."
        columns={[{ label: "Mã hàng" }, { label: "Tên hàng" }, { label: "SL bán", kind: "int" }, { label: "SL trả", kind: "int" }, { label: "Doanh thu", kind: "money" }, { label: "Giá vốn", kind: "money" }, { label: "Lợi nhuận", kind: "money" }]}
        rows={rows.map((row) => [row.sku, row.name, row.quantity, row.returnedQuantity, row.revenue, row.cost, row.profit])}
        totals={["Tổng", `${rows.length} mặt hàng`, total.quantity, total.returned, total.revenue, total.cost, total.profit]}
      />
    </AdminPage>
  );
}
