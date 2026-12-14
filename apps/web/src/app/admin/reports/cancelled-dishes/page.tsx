import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { ReportTable } from "@/components/admin/ReportTable";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { reportFilters, type ReportParams } from "@/lib/report-filters";

export const dynamic = "force-dynamic";

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const when = (date: Date) => date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

/** Báo cáo hủy món: món đã báo bếp bị thu ngân hủy hoặc bếp trả, kèm lý do. */
export default async function CancelledDishesReportPage({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/cancelled-dishes");
  await requireAdminPageFeature("kitchen");
  const params = await searchParams;
  const { branches } = await currentBranch(user);
  const filters = reportFilters(params, branches, "today");
  const items = await prisma.tableOrderItem.findMany({
    where: { kitchenStatus: "CANCELLED", cancelledAt: filters.bounds, ...(filters.branch ? { tableOrder: { branchId: filters.branch } } : {}) },
    orderBy: { cancelledAt: "desc" },
    take: 2000,
    select: { productName: true, unitName: true, quantity: true, price: true, options: true, cancelReason: true, cancelSource: true, cancelledAt: true, cancelledById: true, tableOrder: { select: { code: true, table: { select: { name: true } } } } },
  });
  const userIds = [...new Set(items.map((item) => item.cancelledById).filter((id): id is string => Boolean(id)))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
  const userName = new Map(users.map((item) => [item.id, item.name]));
  const value = (item: (typeof items)[number]) => Number(item.price) * item.quantity;
  const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalValue = items.reduce((sum, item) => sum + value(item), 0);
  const kitchen = items.filter((item) => item.cancelSource === "KITCHEN");
  const byReason = new Map<string, { quantity: number; value: number; lines: number }>();
  for (const item of items) {
    const key = item.cancelReason || "Không ghi lý do";
    const row = byReason.get(key) || { quantity: 0, value: 0, lines: 0 };
    row.quantity += item.quantity;
    row.value += value(item);
    row.lines += 1;
    byReason.set(key, row);
  }
  const reasons = [...byReason.entries()].sort((a, b) => b[1].value - a[1].value);
  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Báo cáo / Hủy món" title="Báo cáo hủy món" description="Món đã báo bếp bị thu ngân hủy hoặc bếp trả lại, kèm lý do, người hủy và giá trị, để kiểm soát thất thoát." />
      <RangeFilter ranges={filters.ranges} range={filters.range} from={filters.from} to={filters.to}>
        <BranchSelect branches={branches.map((item) => ({ id: item.id, name: item.name }))} value={filters.branch || ""} />
      </RangeFilter>
      <section className="grid gap-4 md:grid-cols-3">
        <StatCard label="Số món hủy" value={money(totalQty)} tone="red" hint={`${items.length} lần hủy`} />
        <StatCard label="Giá trị món hủy" value={money(totalValue)} tone="amber" />
        <StatCard label="Bếp trả món" value={money(kitchen.reduce((sum, item) => sum + item.quantity, 0))} tone="blue" hint={`Giá trị ${money(kitchen.reduce((sum, item) => sum + value(item), 0))}`} />
      </section>
      <ReportTable
        title="Theo lý do"
        fileName="huy-mon-theo-ly-do.csv"
        emptyText="Không có món bị hủy trong khoảng thời gian này."
        columns={[{ label: "Lý do" }, { label: "Số lần", kind: "int" }, { label: "Số lượng", kind: "int" }, { label: "Giá trị", kind: "money" }]}
        rows={reasons.map(([reason, row]) => [reason, row.lines, row.quantity, row.value])}
        totals={["Tổng", items.length, totalQty, totalValue]}
      />
      <ReportTable
        title="Chi tiết món hủy"
        fileName="chi-tiet-huy-mon.csv"
        searchable
        emptyText="Không có món bị hủy trong khoảng thời gian này."
        columns={[{ label: "Thời gian" }, { label: "Bàn" }, { label: "Món" }, { label: "SL", kind: "int" }, { label: "Giá trị", kind: "money" }, { label: "Hủy bởi" }, { label: "Người hủy" }, { label: "Lý do" }]}
        rows={items.map((item) => [
          item.cancelledAt ? when(item.cancelledAt) : "",
          `${item.tableOrder.table.name} (${item.tableOrder.code})`,
          `${item.productName}${item.options ? ` (${item.options})` : ""}`,
          item.quantity,
          value(item),
          item.cancelSource === "KITCHEN" ? "Bếp trả món" : "Thu ngân",
          (item.cancelledById && userName.get(item.cancelledById)) || "",
          item.cancelReason || "",
        ])}
        totals={["Tổng", "", "", totalQty, totalValue, "", "", ""]}
      />
    </AdminPage>
  );
}
