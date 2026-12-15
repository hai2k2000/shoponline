import "dotenv/config";
import { createHmac } from "crypto";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

const prisma = newPrismaClient();
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3002";
const secret = process.env.AUTH_SECRET || "change-this-before-production";
const sessionCookie = "shoponline.session";

type UiRoute = {
  path: string;
  title: string;
  table?: boolean;
  createText?: string;
  requireText?: string[];
};

const adminRoutes: UiRoute[] = [
  { path: "/admin/shipments/partners", title: "Đối tác giao hàng", table: true },
  { path: "/admin/shipments/cod", title: "Đối soát COD", table: true },
  { path: "/admin/reports/shipping", title: "Báo cáo giao hàng", table: true },
  { path: "/admin/dashboard", title: "Dashboard điều hành", requireText: ["Doanh thu", "Đơn hàng"] },
  { path: "/admin/orders", title: "Đơn hàng", table: true, createText: "Tạo đơn hàng" },
  { path: "/admin/products", title: "Sản phẩm", table: true, createText: "Tạo sản phẩm" },
  { path: "/admin/dish-options", title: "Ghi chú món (Tùy chọn)", table: true },
  { path: "/admin/categories", title: "Quản lý danh mục", table: true, createText: "Tạo danh mục" },
  { path: "/admin/inventory", title: "Kho hàng", table: true },
  { path: "/admin/customers", title: "Khách hàng", table: true, createText: "Tạo khách hàng" },
  { path: "/admin/customers/groups", title: "Nhóm khách hàng", table: true, createText: "Tạo nhóm" },
  { path: "/admin/price-books", title: "Bảng giá", table: true, createText: "Tạo bảng giá" },
  { path: "/admin/stock-transfers", title: "Chuyển hàng", table: true },
  { path: "/admin/internal-uses", title: "Xuất dùng nội bộ", table: true, createText: "Xuất dùng nội bộ" },
  { path: "/admin/productions", title: "Sản xuất", table: true },
  { path: "/admin/staff/shifts", title: "Ca làm việc", table: true },
  { path: "/admin/staff/schedule", title: "Lịch làm việc", table: true, requireText: ["Sao chép tuần trước", "Thứ hai"] },
  { path: "/admin/staff/timesheet", title: "Chấm công", table: true },
  { path: "/admin/staff/payroll", title: "Bảng lương", table: true, createText: "Tạo bảng lương" },
  { path: "/admin/staff/commissions", title: "Bảng hoa hồng", table: true, createText: "Bảng hoa hồng" },
  { path: "/admin/staff/salary-settings", title: "Thiết lập lương", table: true },
  { path: "/admin/tables", title: "Phòng bàn", table: true, createText: "Thêm phòng/bàn" },
  { path: "/admin/rooms", title: "Phòng lưu trú", requireText: ["Hạng phòng", "Thêm"] },
  { path: "/admin/front-desk", title: "Lễ tân", requireText: ["Sơ đồ", "Danh sách", "Lịch"] },
  { path: "/admin/front-desk?view=list", title: "Lễ tân", requireText: ["Trạng thái"] },
  { path: "/admin/front-desk?view=calendar", title: "Lễ tân", requireText: ["Tuần sau"] },
  { path: "/admin/reports/stays", title: "Báo cáo lưu trú", requireText: ["Công suất phòng", "Theo kênh đặt phòng", "Xuất file"] },
  { path: "/admin/ota", title: "Kênh OTA", requireText: ["Booking.com", "Agoda", "Nhật ký đồng bộ"] },
  { path: "/admin/reservations", title: "Đặt bàn", table: true, createText: "Đặt bàn" },
  { path: "/admin/pos/tables", title: "Thu ngân phòng bàn", requireText: ["Phòng bàn", "Thực đơn"] },
  { path: "/admin/kitchen", title: "Màn hình bếp", requireText: ["Chờ chế biến", "chờ cung ứng"] },
  { path: "/admin/e-invoices", title: "Hóa đơn điện tử", table: true },
  { path: "/admin/settings/e-invoice", title: "Hóa đơn điện tử", requireText: ["Nhà cung cấp", "Ký hiệu"] },
  { path: "/admin/settings/channels", title: "Kênh bán hàng", requireText: ["Liên kết hàng hóa", "Nhật ký đồng bộ"] },
  { path: "/admin/settings/channels/products", title: "Liên kết hàng hóa", table: true },
  { path: "/admin/settings/channels/logs", title: "Nhật ký đồng bộ", table: true },
  { path: "/admin/messages", title: "Tin nhắn Zalo, SMS", table: true },
  { path: "/admin/settings/messaging", title: "Tin nhắn Zalo, SMS", requireText: ["Nhà cung cấp", "Cảm ơn sau khi mua hàng"] },
  { path: "/admin/settings/surcharges", title: "Thu khác", requireText: ["Tìm kiếm", "Tự động đưa vào hóa đơn"] },
  { path: "/admin/settings/website", title: "Trang công khai", requireText: ["Tải ảnh", "Xem trang khách", "Nhóm ảnh"] },
  { path: "/admin/reports/staff", title: "Báo cáo nhân viên", table: true },
  { path: "/admin/reports/sales", title: "Báo cáo bán hàng", requireText: ["Doanh thu thuần", "Xuất file"] },
  { path: "/admin/reports/products", title: "Báo cáo hàng hóa", requireText: ["Mối quan tâm", "Xuất file"] },
  { path: "/admin/reports/fashion", title: "Báo cáo thời trang", requireText: ["Mối quan tâm", "Xuất file"] },
  { path: "/admin/reports/fashion?view=slow", title: "Báo cáo thời trang", requireText: ["Hàng chậm bán", "Xuất file"] },
  { path: "/admin/reports/fashion?view=forecast", title: "Báo cáo thời trang", requireText: ["Dự kiến hết hàng", "Xuất file"] },
  { path: "/admin/reports/products?view=stock", title: "Báo cáo hàng hóa", requireText: ["Tồn đầu kỳ", "Xuất file"] },
  { path: "/admin/reports/channels", title: "Báo cáo kênh bán hàng", requireText: ["Kênh bán", "Xuất file"] },
  { path: "/admin/reports/promotions", title: "Báo cáo khuyến mại", table: true },
  { path: "/admin/reports/cancelled-dishes", title: "Báo cáo hủy món", requireText: ["Theo lý do", "Chi tiết món hủy"] },
  { path: "/admin/products/attributes", title: "Thuộc tính và thương hiệu", requireText: ["Thuộc tính", "Thương hiệu"] },
  { path: "/admin/customer-orders", title: "Đặt hàng", requireText: ["Tìm kiếm", "Đang giữ hàng"] },
  { path: "/admin/reports/customers", title: "Báo cáo khách hàng", requireText: ["Bán hàng theo khách", "Mối quan tâm"] },
  { path: "/admin/reports/suppliers", title: "Báo cáo nhà cung cấp", requireText: ["Nhập hàng theo NCC", "Mối quan tâm"] },
  { path: "/admin/reports/finance", title: "Báo cáo tài chính", requireText: ["Lợi nhuận thuần", "Xuất file"] },
  { path: "/admin/settings/branches", title: "Chi nhánh", table: true, createText: "Thêm chi nhánh" },
  { path: "/admin/customers/timeline", title: "CSKH", requireText: ["Tạo ghi chú", "Tìm kiếm"] },
  { path: "/admin/suppliers", title: "Quản lý nhà cung cấp", table: true, createText: "Tạo nhà cung cấp" },
  { path: "/admin/finance/expenses", title: "Quản lý chi phí", table: true, createText: "Tạo chi phí" },
  { path: "/admin/finance/debts", title: "Quản lý công nợ", table: true, createText: "Tạo công nợ" },
  { path: "/admin/finance/cash-book", title: "Sổ quỹ", table: true, createText: "Lập phiếu thu", requireText: ["Quỹ đầu kỳ", "Tồn quỹ", "Lập phiếu chi"] },
  { path: "/admin/reports/end-of-day", title: "Báo cáo cuối ngày", requireText: ["Bán hàng", "Thu chi", "Hàng hóa đã bán", "In báo cáo"] },
  { path: "/admin/finance/payments", title: "Giao dịch thanh toán", table: true, createText: "Ghi nhận thanh toán" },
  { path: "/admin/shipments", title: "Quản lý vận đơn", table: true, createText: "Tạo vận đơn" },
  { path: "/admin/purchases", title: "Đơn nhập hàng", table: true, createText: "Tạo đơn nhập" },
  { path: "/admin/stocktakes", title: "Phiếu kiểm kho", table: true, createText: "Kiểm kho" },
  { path: "/admin/inventory/batches", title: "Lô, hạn sử dụng", requireText: ["Tìm kiếm", "Sắp hết hạn"] },
  { path: "/admin/write-offs", title: "Phiếu xuất hủy", table: true, createText: "Xuất hủy" },
  { path: "/admin/supplier-returns", title: "Phiếu trả hàng nhập", table: true, createText: "Trả hàng nhập" },
  { path: "/admin/returns", title: "Trả hàng và hoàn tiền", table: true, createText: "Tạo yêu cầu" },
  { path: "/admin/promotions", title: "Khuyến mãi", table: true, createText: "Tạo mã" },
  { path: "/admin/reports", title: "Báo cáo", requireText: ["Doanh thu", "Lợi nhuận"] },
  { path: "/admin/users", title: "Quản lý người dùng", table: true, createText: "Tạo người dùng" },
  { path: "/admin/settings", title: "Thiết lập", requireText: ["Thông tin cửa hàng", "Thanh toán mã QR", "Tích điểm", "Khóa sổ"] },
  { path: "/admin/settings/print-templates", title: "Mẫu in", table: true, createText: "Thêm mẫu in" },
  { path: "/admin/audit", title: "Lịch sử thao tác", table: true, requireText: ["Bộ lọc", "Chức năng", "Xuất file CSV"] },
  { path: "/admin/automation", title: "Tự động hóa vận hành", requireText: ["Lịch sử chạy automation", "Tổng lần chạy"] },
  { path: "/admin/system", title: "System status", requireText: ["release:readiness", "Business data snapshot", "Operator UAT checklist"] },
  { path: "/admin/notifications", title: "Thông báo", table: true, requireText: ["Đánh dấu đã đọc"] },
];

function tokenFor(user: { id: string; email: string; role: string }) {
  const body = Buffer.from(JSON.stringify({ userId: user.id, email: user.email, role: user.role, exp: Date.now() + 60 * 60 * 1000 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function assertIncludes(body: string, text: string, path: string) {
  if (!body.includes(text)) throw new Error(`${path}: missing expected UI text "${text}".`);
}

function assertNoRenderError(body: string, path: string) {
  const lower = body.toLowerCase();
  const badSignals = ["application error", "internal server error", "hydration failed", "runtime error", "uncaught error"];
  for (const signal of badSignals) {
    if (lower.includes(signal)) throw new Error(`${path}: page contains error signal "${signal}".`);
  }
}

function assertTablePattern(body: string, route: UiRoute) {
  assertIncludes(body, "Tìm kiếm", route.path);
  if (!body.includes("<table") && !body.includes("role=\"table\"")) throw new Error(`${route.path}: expected table/list-first markup.`);
  if (route.createText) assertIncludes(body, route.createText, route.path);
}

async function checkRoute(route: UiRoute, cookie: string) {
  const response = await fetch(`${baseUrl}${route.path}`, { redirect: "manual", headers: { cookie } });
  const body = await response.text();
  if (response.status !== 200) throw new Error(`${route.path}: expected HTTP 200, got ${response.status}. Body: ${body.slice(0, 240)}`);
  assertNoRenderError(body, route.path);
  assertIncludes(body, route.title, route.path);
  for (const text of route.requireText || []) assertIncludes(body, text, route.path);
  if (route.table) assertTablePattern(body, route);
}

async function main() {
  const admin = await prisma.user.findFirst({ where: { email: "admin@shoponline.local", status: "ACTIVE" } });
  if (!admin) throw new Error("Missing admin user.");
  const cookie = `${sessionCookie}=${tokenFor(admin)}`;

  for (const route of adminRoutes) await checkRoute(route, cookie);
  console.log(`ShopOnline admin UI smoke passed (${adminRoutes.length} routes)`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
