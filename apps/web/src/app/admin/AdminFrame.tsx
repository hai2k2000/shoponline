"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Smartphone, Wrench, PackageCheck, Armchair, Ban, Banknote, BarChart3, Bell, BookOpen, Boxes, Building2, CalendarCheck, CalendarClock, CalendarDays, ChefHat, ClipboardCheck, ClipboardList, FileCheck2, Fingerprint, LayoutDashboard, ArrowLeftRight, LogOut, Package, PackageMinus, PackageX, Percent, ReceiptText, Settings, SlidersHorizontal, ShieldCheck, Store, Tags, Timer, Truck, UserCheck, Undo2, Users, UtensilsCrossed, WalletCards, MessageSquareText, Factory, ListChecks, BedDouble, ConciergeBell, Globe2 } from "lucide-react";
import { canReadAdminPage, type AdminPagePermission } from "@/lib/admin-permissions";
import { hasFeature, type FeatureKey } from "@/lib/business-types";

type AdminUser = { name: string; email: string; role: string } | null;
type NavItem = { label: string; href: string; icon: ComponentType<{ className?: string }>; permission: AdminPagePermission; feature?: FeatureKey };
type NavGroup = { label: string; items: NavItem[] };

const navGroups: NavGroup[] = [
  { label: "Tổng quan", items: [{ label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard, permission: "dashboard:read" }] },
  {
    label: "Bán hàng",
    items: [
      { label: "Thu ngân", href: "/admin/pos", icon: Store, permission: "orders:read", feature: "store" },
      { label: "Thu ngân phòng bàn", href: "/admin/pos/tables", icon: UtensilsCrossed, permission: "orders:read", feature: "tables" },
      { label: "Màn hình bếp", href: "/admin/kitchen", icon: ChefHat, permission: "orders:read", feature: "kitchen" },
      { label: "Phòng bàn", href: "/admin/tables", icon: Armchair, permission: "orders:read", feature: "tables" },
      { label: "Đặt bàn", href: "/admin/reservations", icon: CalendarClock, permission: "orders:read", feature: "reservations" },
      { label: "Đặt hàng", href: "/admin/customer-orders", icon: PackageCheck, permission: "orders:read", feature: "customerOrders" },
      { label: "Đơn hàng", href: "/admin/orders", icon: ClipboardList, permission: "orders:read" },
      { label: "Trả hàng", href: "/admin/returns", icon: ReceiptText, permission: "returns:read", feature: "store" },
      { label: "Khuyến mãi", href: "/admin/promotions", icon: WalletCards, permission: "promotions:read" },
    ],
  },
  { label: "Lưu trú", items: [
      { label: "Lễ tân", href: "/admin/front-desk", icon: ConciergeBell, permission: "orders:read", feature: "rooms" },
      { label: "Kênh OTA", href: "/admin/ota", icon: Globe2, permission: "settings:read", feature: "rooms" },
      { label: "Phòng lưu trú", href: "/admin/rooms", icon: BedDouble, permission: "orders:read", feature: "rooms" },
      { label: "Tài sản", href: "/admin/room-assets", icon: Wrench, permission: "orders:read", feature: "rooms" },
      { label: "Trang công khai", href: "/admin/settings/website", icon: Store, permission: "settings:read", feature: "rooms" },
      { label: "Bản mobile nhân viên", href: "/m", icon: Smartphone, permission: "orders:read", feature: "rooms" },
  ] },
  { label: "Giao hàng", items: [
      { label: "Vận chuyển", href: "/admin/shipments", icon: Truck, permission: "shipments:read", feature: "store" },
      { label: "Đối tác giao hàng", href: "/admin/shipments/partners", icon: Truck, permission: "shipments:read", feature: "store" },
      { label: "Đối soát COD", href: "/admin/shipments/cod", icon: WalletCards, permission: "shipments:read", feature: "store" },
  ] },
  {
    label: "Kho và hàng hóa",
    items: [
      { label: "Sản phẩm", href: "/admin/products", icon: Package, permission: "products:read" },
      { label: "Danh mục", href: "/admin/categories", icon: Boxes, permission: "categories:read" },
      { label: "Thuộc tính, thương hiệu", href: "/admin/products/attributes", icon: Tags, permission: "products:read", feature: "variants" },
      { label: "Bảng giá", href: "/admin/price-books", icon: Tags, permission: "products:read", feature: "store" },
      { label: "Ghi chú món", href: "/admin/dish-options", icon: ListChecks, permission: "products:read", feature: "dishOptions" },
      { label: "Kho hàng", href: "/admin/inventory", icon: Boxes, permission: "inventory:read" },
      { label: "Kiểm kho", href: "/admin/stocktakes", icon: ClipboardCheck, permission: "inventory:read" },
      { label: "Lô, hạn sử dụng", href: "/admin/inventory/batches", icon: CalendarClock, permission: "inventory:read", feature: "batches" },
      { label: "Chuyển hàng", href: "/admin/stock-transfers", icon: ArrowLeftRight, permission: "inventory:read", feature: "store" },
      { label: "Nhập hàng", href: "/admin/purchases", icon: ReceiptText, permission: "purchases:read" },
      { label: "Trả hàng nhập", href: "/admin/supplier-returns", icon: Undo2, permission: "purchases:read" },
      { label: "Xuất hủy", href: "/admin/write-offs", icon: PackageX, permission: "inventory:read" },
      { label: "Xuất dùng nội bộ", href: "/admin/internal-uses", icon: PackageMinus, permission: "inventory:read", feature: "store" },
      { label: "Sản xuất", href: "/admin/productions", icon: Factory, permission: "inventory:read", feature: "productions" },
    ],
  },
  {
    label: "Quan hệ",
    items: [
      { label: "Khách hàng", href: "/admin/customers", icon: Users, permission: "customers:read" },
      { label: "Nhóm khách hàng", href: "/admin/customers/groups", icon: Users, permission: "customers:read" },
      { label: "CSKH", href: "/admin/customers/timeline", icon: Bell, permission: "customers:read" },
      { label: "Tin nhắn Zalo, SMS", href: "/admin/messages", icon: MessageSquareText, permission: "customers:read" },
      { label: "Nhà cung cấp", href: "/admin/suppliers", icon: Truck, permission: "suppliers:read" },
    ],
  },
  {
    label: "Tài chính",
    items: [
      { label: "Sổ quỹ", href: "/admin/finance/cash-book", icon: BookOpen, permission: "finance:read" },
      { label: "Thanh toán", href: "/admin/finance/payments", icon: WalletCards, permission: "finance:read" },
      { label: "Chi phí", href: "/admin/finance/expenses", icon: ReceiptText, permission: "finance:read" },
      { label: "Công nợ", href: "/admin/finance/debts", icon: BarChart3, permission: "finance:read" },
      { label: "Hóa đơn điện tử", href: "/admin/e-invoices", icon: FileCheck2, permission: "finance:read" },
      { label: "Ca làm việc", href: "/admin/staff/shifts", icon: Timer, permission: "finance:read" },
    ],
  },
  {
    label: "Báo cáo",
    items: [
      { label: "Báo cáo", href: "/admin/reports", icon: BarChart3, permission: "reports:read" },
      { label: "Báo cáo cuối ngày", href: "/admin/reports/end-of-day", icon: CalendarCheck, permission: "reports:read" },
      { label: "Báo cáo bán hàng", href: "/admin/reports/sales", icon: BarChart3, permission: "reports:read" },
      { label: "Báo cáo hàng hóa", href: "/admin/reports/products", icon: Package, permission: "reports:read" },
      { label: "Báo cáo thời trang", href: "/admin/reports/fashion", icon: Package, permission: "reports:read", feature: "variants" },
      { label: "Báo cáo lưu trú", href: "/admin/reports/stays", icon: BedDouble, permission: "reports:read", feature: "rooms" },
      { label: "Báo cáo kênh bán", href: "/admin/reports/channels", icon: Store, permission: "reports:read", feature: "store" },
      { label: "Báo cáo khuyến mại", href: "/admin/reports/promotions", icon: BarChart3, permission: "reports:read" },
      { label: "Báo cáo giao hàng", href: "/admin/reports/shipping", icon: Truck, permission: "shipments:read", feature: "store" },
      { label: "Báo cáo hủy món", href: "/admin/reports/cancelled-dishes", icon: Ban, permission: "reports:read", feature: "kitchen" },
      { label: "Báo cáo khách hàng", href: "/admin/reports/customers", icon: Users, permission: "reports:read" },
      { label: "Báo cáo nhà cung cấp", href: "/admin/reports/suppliers", icon: Truck, permission: "reports:read" },
      { label: "Báo cáo tài chính", href: "/admin/reports/finance", icon: WalletCards, permission: "reports:read" },
      { label: "Báo cáo nhân viên", href: "/admin/reports/staff", icon: UserCheck, permission: "reports:read" },
    ],
  },
  {
    label: "Nhân viên",
    items: [
      { label: "Lịch làm việc", href: "/admin/staff/schedule", icon: CalendarDays, permission: "users:read" },
      { label: "Chấm công", href: "/admin/staff/timesheet", icon: Fingerprint, permission: "users:read" },
      { label: "Bảng lương", href: "/admin/staff/payroll", icon: Banknote, permission: "finance:read" },
      { label: "Bảng hoa hồng", href: "/admin/staff/commissions", icon: Percent, permission: "users:read" },
      { label: "Thiết lập lương", href: "/admin/staff/salary-settings", icon: SlidersHorizontal, permission: "finance:read" },
    ],
  },
  {
    label: "Hệ thống",
    items: [
      { label: "Lịch sử thao tác", href: "/admin/audit", icon: ShieldCheck, permission: "system:read" },
      { label: "Thông báo", href: "/admin/notifications", icon: Bell, permission: "notifications:read" },
      { label: "Automation", href: "/admin/automation", icon: Settings, permission: "system:read" },
      { label: "System", href: "/admin/system", icon: ShieldCheck, permission: "system:read" },
      { label: "Người dùng", href: "/admin/users", icon: Users, permission: "users:read" },
      { label: "Thiết lập", href: "/admin/settings", icon: Settings, permission: "settings:read" },
    ],
  },
];

const activeNavClass = "bg-gradient-to-r from-teal-700 via-cyan-600 to-teal-400 text-white shadow-sm shadow-teal-900/15";

type BranchState = { currentId: string | null; options: Array<{ id: string; name: string }> } | null;

export function AdminFrame({ user, branch, businessType, children }: { user: AdminUser; branch?: BranchState; businessType?: string | null; children: ReactNode }) {
  const pathname = usePathname();
  // Nhóm người dùng bấm mở/đóng, đảo so với mặc định (chỉ mở nhóm chứa trang đang xem).
  const [toggled, setToggled] = useState<string[]>([]);
  if (pathname === "/admin/login") return <>{children}</>;

  const visibleGroups = navGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => canReadAdminPage(user?.role, item.permission) && (!item.feature || hasFeature(businessType, item.feature))) }))
    .filter((group) => group.items.length > 0);
  // Highlight only the most specific matching item (e.g. "Báo cáo cuối ngày" rather than "Báo cáo").
  const activeHref = navGroups
    .flatMap((group) => group.items.map((item) => item.href))
    .filter((href) => pathname === href || (href !== "/admin/dashboard" && pathname.startsWith(`${href}/`)))
    .sort((left, right) => right.length - left.length)[0];
  const activeGroup = visibleGroups.find((group) => group.items.some((item) => item.href === activeHref))?.label;
  const toggle = (label: string) => setToggled((current) => (current.includes(label) ? current.filter((item) => item !== label) : [...current, label]));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950 lg:flex">
      <aside className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-3 px-4 py-4 lg:px-5 lg:pt-5">
          <a href="/admin/dashboard" className="flex min-w-0 items-center gap-3 rounded-lg">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-teal-600 to-cyan-500 text-white shadow-sm shadow-teal-900/20"><Store className="size-[18px]" /></span>
            <span className="min-w-0">
              <span className="block text-base font-bold leading-5 tracking-tight">ShopOnline</span>
              <span className="block text-xs font-medium text-slate-500">Business Hub</span>
            </span>
          </a>
          <a className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 lg:hidden" href="/admin/logout"><LogOut className="size-4" />Đăng xuất</a>
        </div>
        {branch?.options.length ? <BranchSwitcher branch={branch} /> : null}

        <nav aria-label="Menu quản trị" className="flex gap-1 overflow-x-auto px-4 pb-3 [scrollbar-width:thin] lg:grid lg:flex-1 lg:content-start lg:gap-3 lg:px-3 lg:pb-4 lg:overflow-y-auto">
          {visibleGroups.map((group) => {
            const single = group.items.length === 1;
            const open = single || (group.label === activeGroup) !== toggled.includes(group.label);
            return (
            <div key={group.label} className="flex gap-1 lg:grid lg:gap-0.5">
              {single ? <p className="hidden px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">{group.label}</p> : (
                <button type="button" aria-expanded={open} onClick={() => toggle(group.label)} className="hidden min-h-8 cursor-pointer items-center justify-between rounded-lg px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-700 lg:flex">
                  <span>{group.label}{open ? "" : <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-px text-[10px] text-slate-500">{group.items.length}</span>}</span><ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.href === activeHref;
                return (
                  <a key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`${open ? "" : "lg:hidden "}group inline-flex min-h-10 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active ? activeNavClass : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-950"}`}>
                    <Icon className={`size-4 shrink-0 ${active ? "" : "text-slate-400 group-hover:text-teal-600"}`} />
                    {item.label}
                  </a>
                );
              })}
            </div>
            );
          })}
        </nav>

        {user ? (
          <div className="hidden items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm lg:flex">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-50 text-sm font-bold uppercase text-teal-700 ring-1 ring-teal-100">{user.name.trim().charAt(0) || "?"}</span>
            <div className="min-w-0 flex-1"><strong className="block truncate font-semibold">{user.name}</strong><p className="truncate text-xs text-slate-500">{viRole(user.role)} · {user.email}</p></div>
            <a href="/admin/logout" title="Đăng xuất" className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"><LogOut className="size-4" />Đăng xuất</a>
          </div>
        ) : (
          <a className="mx-4 mb-4 hidden min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 lg:inline-flex" href="/admin/logout"><LogOut className="size-4" />Đăng xuất</a>
        )}
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function BranchSwitcher({ branch }: { branch: NonNullable<BranchState> }) {
  const [busy, setBusy] = useState(false);
  const current = branch.options.find((item) => item.id === branch.currentId) || branch.options[0];
  async function change(branchId: string) {
    setBusy(true);
    const response = await fetch("/api/admin/branches/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ branchId }) }).catch(() => null);
    if (response?.ok) window.location.reload();
    else setBusy(false);
  }
  return (
    <label className="mx-4 mb-3 flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300">
      <Building2 className="size-4 shrink-0 text-teal-600" />
      {branch.options.length > 1 ? (
        <select aria-label="Chi nhánh làm việc" disabled={busy} value={current?.id} onChange={(event) => void change(event.target.value)} className="min-w-0 flex-1 truncate bg-transparent outline-none">
          {branch.options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      ) : <span className="truncate">{current?.name}</span>}
    </label>
  );
}

function viRole(role: string) {
  return ({ ADMIN: "Quản trị", MANAGER: "Quản lý", SALES: "Bán hàng", WAREHOUSE: "Kho", ACCOUNTANT: "Kế toán", MARKETING: "Marketing" } as Record<string, string>)[role] || role;
}
