import Link from "next/link";
import { canReadAdminPage, type AdminPagePermission } from "@/lib/admin-permissions";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { getBusinessType } from "@/lib/admin-feature";
import { hasFeature } from "@/lib/business-types";
import { getDashboardData } from "@/server/services/reporting-service";
import { stayReport, stayToday } from "@/server/services/room-report-service";
import { auditDateBounds } from "@/server/services/audit-service";

export const dynamic = "force-dynamic";

const adminLinks: Array<[string, string, AdminPagePermission]> = [
  ["Sản phẩm", "/admin/products", "products:read"],
  ["Danh mục", "/admin/categories", "categories:read"],
  ["Kho hàng", "/admin/inventory", "inventory:read"],
  ["Đơn hàng", "/admin/orders", "orders:read"],
  ["Khách hàng", "/admin/customers", "customers:read"],
  ["Nhà cung cấp", "/admin/suppliers", "suppliers:read"],
  ["Chi phí", "/admin/finance/expenses", "finance:read"],
  ["Công nợ", "/admin/finance/debts", "finance:read"],
  ["Báo cáo", "/admin/reports", "reports:read"],
  ["Người dùng", "/admin/users", "users:read"],
  ["Cài đặt", "/admin/settings", "settings:read"],
];

export default async function AdminDashboardPage() {
  const user = await requireAdminPageUser("dashboard:read", "/admin/dashboard");

  const { metrics, recentOrders } = await getDashboardData(prisma);
  const stays = hasFeature(await getBusinessType(), "rooms") ? await stayToday(prisma, null) : null;
  const stayMonth = stays?.rooms ? await stayReport(prisma, auditDateBounds({ range: "month", from: "", to: "" }), null) : null;
  const visibleLinks = adminLinks.filter(([, , permission]) => canReadAdminPage(user.role, permission));

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-950 sm:px-6 lg:px-8 lg:py-6">
      <div className="mx-auto grid max-w-7xl gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-teal-700">ShopOnline Admin</p>
            <h1 className="mt-1 text-[1.75rem] font-bold leading-9 tracking-tight">Dashboard điều hành</h1>
            <p className="mt-1 text-sm text-slate-600">{user.name} - {viRole(user.role)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50" href="/">Ra website</Link>
            {/* Thẻ <a> thường: Link của Next tự tải trước (prefetch) và sẽ chạy đăng xuất. */}
            <a className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700" href="/admin/logout">Đăng xuất</a>
          </div>
        </header>

        <section className="grid gap-4 md:grid-cols-4">
          <Metric label="Doanh thu hoàn tất" value={money(metrics.revenue)} tone="emerald" />
          <Metric label="Lợi nhuận ước tính" value={money(metrics.estimatedProfit)} tone={metrics.estimatedProfit >= 0 ? "emerald" : "red"} />
          <Metric label="Giá vốn tháng" value={money(metrics.cogs)} />
          <Metric label="Đơn hôm nay" value={metrics.todayOrders} />
          <Metric label="Đơn trong tháng" value={metrics.monthOrders} />
          <Metric label="Phải thu" value={money(metrics.receivable)} />
          <Metric label="Phải trả" value={money(metrics.payable)} />
          <Metric label="Tồn thấp" value={metrics.lowStockCount} tone={metrics.lowStockCount ? "amber" : "emerald"} />
          <Metric label="Chi phí tháng" value={money(metrics.expenses)} />
        </section>

        {stays?.rooms ? (
          <section className="grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Lưu trú hôm nay</h2>
              <div className="flex gap-3 text-sm font-semibold text-emerald-700"><Link href="/admin/front-desk">Lễ tân</Link>{canReadAdminPage(user.role, "reports:read") ? <Link href="/admin/reports/stays">Báo cáo lưu trú</Link> : null}</div>
            </div>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
              <Metric label="Phòng có khách" value={`${stays.inHouse} / ${stays.rooms}`} tone="emerald" />
              <Metric label="Khách đến hôm nay" value={stays.arrivals} />
              <Metric label="Khách trả phòng hôm nay" value={stays.departures} />
              <Metric label="Phòng chưa dọn" value={stays.dirty} tone={stays.dirty ? "amber" : "emerald"} />
              <Metric label="Công suất tháng" value={`${stayMonth!.occupancy}%`} />
              <Metric label="Doanh thu lưu trú tháng" value={money(stayMonth!.revenue)} tone="emerald" />
            </div>
          </section>
        ) : null}

        <section className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold">Đơn hàng gần đây</h2>
              <Link className="text-sm font-semibold text-emerald-700" href="/admin/orders">Xem tất cả</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3">Mã đơn</th><th className="px-4 py-3">Khách</th><th className="px-4 py-3">Sản phẩm</th><th className="px-4 py-3">Tổng</th><th className="px-4 py-3">Trạng thái</th></tr></thead>
                <tbody>{recentOrders.map((order) => <tr key={order.id} className="border-t border-slate-100"><td className="px-4 py-3 font-semibold">{order.orderCode}</td><td className="px-4 py-3">{order.customerName}</td><td className="px-4 py-3">{order.items.map((item) => `${item.productName} x${item.quantity}`).join(", ")}</td><td className="px-4 py-3">{money(order.total)}</td><td className="px-4 py-3">{viOrderStatus(order.orderStatus)}</td></tr>)}</tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-4">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="font-semibold">Tổng quan dữ liệu</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <Mini label="Sản phẩm" value={metrics.productCount} />
                <Mini label="Danh mục" value={metrics.categoryCount} />
                <Mini label="Khách hàng" value={metrics.customerCount} />
                <Mini label="Nhà cung cấp" value={metrics.supplierCount} />
                <Mini label="Tổng đơn" value={metrics.orderCount} />
                <Mini label="Tồn thấp" value={metrics.lowStockCount} />
              </div>
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="font-semibold">Điều hướng nhanh</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">{visibleLinks.map(([label, href]) => <Link key={href} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-teal-200 hover:bg-teal-50/60 hover:text-teal-800" href={href}>{label}</Link>)}</div>
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}

function Metric({ label, value, tone = "slate" }: { label: string; value: string | number; tone?: "slate" | "emerald" | "amber" | "red" }) {
  const colors = { slate: "text-slate-950", emerald: "text-emerald-700", amber: "text-amber-700", red: "text-red-700" };
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/5"><span className="text-xs font-medium text-slate-500">{label}</span><strong className={`mt-1.5 block text-2xl font-bold tracking-tight tabular-nums ${colors[tone]}`}>{value}</strong></article>;
}

function Mini({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-100"><span className="text-xs font-medium text-slate-500">{label}</span><strong className="mt-1 block text-lg font-bold tabular-nums">{value}</strong></div>;
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value || 0);
}

function viRole(role: string) {
  return ({ ADMIN: "Quản trị", MANAGER: "Quản lý", SALES: "Bán hàng", WAREHOUSE: "Kho", ACCOUNTANT: "Kế toán", MARKETING: "Marketing" } as Record<string, string>)[role] || role;
}

function viOrderStatus(status: string) {
  return ({ NEW: "Mới", CONFIRMED: "Đã xác nhận", PACKING: "Đang đóng gói", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã huỷ", RETURNED: "Đã trả hàng" } as Record<string, string>)[status] || status;
}
