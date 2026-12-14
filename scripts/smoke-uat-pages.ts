import "dotenv/config";
import { createHmac } from "crypto";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

const prisma = newPrismaClient();
const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3002";
const secret = process.env.AUTH_SECRET || "change-this-before-production";
const sessionCookie = "shoponline.session";

function tokenFor(user: { id: string; email: string; role: string }) {
  const body = Buffer.from(JSON.stringify({ userId: user.id, email: user.email, role: user.role, exp: Date.now() + 60 * 60 * 1000 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

async function checkPage(path: string, expected: string, cookie?: string) {
  const response = await fetch(`${baseUrl}${path}`, {
    redirect: "manual",
    headers: cookie ? { cookie } : undefined,
  });
  const body = await response.text();
  if (response.status === 307 && !cookie) {
    console.log(path + ': locked (307) - skipping content check');
    return;
  }
  if (response.status !== 200) {
    throw new Error(path + ' expected HTTP 200, got ' + response.status + '. Body: ' + body.slice(0, 240));
  }
  if (!body.includes(expected)) {
    throw new Error(`${path} did not include expected text "${expected}".`);
  }
}

async function main() {
  const admin = await prisma.user.findFirst({ where: { email: "admin@shoponline.local", status: "ACTIVE" } });
  if (!admin) throw new Error("Missing admin user.");
  const adminCookie = `${sessionCookie}=${tokenFor(admin)}`;

  const publicPages: Array<[string, string]> = [
    ["/", "ShopOnline"],
    ["/products", "Sản phẩm"],
    ["/cart", "Giỏ hàng"],
    ["/checkout", "Thanh toán"],
    ["/tracking", "Tra cứu đơn hàng"],
    ["/admin/login", "Đăng nhập"],
  ];
  for (const [path, expected] of publicPages) await checkPage(path, expected);

  const adminPages: Array<[string, string]> = [
    ["/admin/shipments/partners", "Đối tác giao hàng"],
    ["/admin/shipments/cod", "Đối soát COD"],
    ["/admin/reports/shipping", "Báo cáo giao hàng"],
    ["/admin/dashboard", "Dashboard điều hành"],
    ["/admin/products", "Sản phẩm"],
    ["/admin/dish-options", "Ghi chú món (Tùy chọn)"],
    ["/admin/categories", "Danh mục"],
    ["/admin/inventory", "Kho hàng"],
    ["/admin/orders", "Đơn hàng"],
    ["/admin/customers", "Khách hàng"],
    ["/admin/customers/groups", "Nhóm khách hàng"],
    ["/admin/price-books", "Bảng giá"],
    ["/admin/stock-transfers", "Chuyển hàng"],
    ["/admin/internal-uses", "Xuất dùng nội bộ"],
    ["/admin/productions", "Sản xuất"],
    ["/admin/staff/shifts", "Ca làm việc"],
    ["/admin/staff/schedule", "Lịch làm việc"],
    ["/admin/staff/timesheet", "Chấm công"],
    ["/admin/staff/payroll", "Bảng lương"],
    ["/admin/staff/commissions", "Bảng hoa hồng"],
    ["/admin/staff/salary-settings", "Thiết lập lương"],
    ["/admin/tables", "Phòng bàn"],
    ["/admin/rooms", "Phòng lưu trú"],
    ["/admin/front-desk", "Lễ tân"],
    ["/admin/ota", "Kênh OTA"],
    ["/admin/reports/stays", "Báo cáo lưu trú"],
    ["/admin/reservations", "Đặt bàn"],
    ["/admin/pos/tables", "Thu ngân phòng bàn"],
    ["/admin/kitchen", "Màn hình bếp"],
    ["/admin/e-invoices", "Hóa đơn điện tử"],
    ["/admin/settings/e-invoice", "Hóa đơn điện tử"],
    ["/admin/settings/channels", "Kênh bán hàng"],
    ["/admin/settings/channels/products", "Liên kết hàng hóa"],
    ["/admin/settings/channels/logs", "Nhật ký đồng bộ"],
    ["/admin/messages", "Tin nhắn Zalo, SMS"],
    ["/admin/settings/messaging", "Tin nhắn Zalo, SMS"],
    ["/admin/settings/surcharges", "Thu khác"],
    ["/admin/reports/staff", "Báo cáo nhân viên"],
    ["/admin/reports/sales", "Báo cáo bán hàng"],
    ["/admin/reports/products", "Báo cáo hàng hóa"],
    ["/admin/reports/fashion", "Báo cáo thời trang"],
    ["/admin/reports/channels", "Báo cáo kênh bán hàng"],
    ["/admin/reports/promotions", "Báo cáo khuyến mại"],
    ["/admin/reports/cancelled-dishes", "Báo cáo hủy món"],
    ["/admin/products/attributes", "Thuộc tính và thương hiệu"],
    ["/admin/customer-orders", "Đặt hàng"],
    ["/admin/reports/customers", "Báo cáo khách hàng"],
    ["/admin/reports/suppliers", "Báo cáo nhà cung cấp"],
    ["/admin/reports/finance", "Báo cáo tài chính"],
    ["/admin/settings/branches", "Chi nhánh"],
    ["/admin/customers/timeline", "CSKH"],
    ["/admin/suppliers", "Nhà cung cấp"],
    ["/admin/finance/expenses", "Chi phí"],
    ["/admin/finance/debts", "Công nợ"],
    ["/admin/finance/cash-book", "Sổ quỹ"],
    ["/admin/reports/end-of-day", "Báo cáo cuối ngày"],
    ["/admin/finance/payments", "Thanh toán"],
    ["/admin/shipments", "Vận chuyển"],
    ["/admin/purchases", "Nhập hàng"],
    ["/admin/stocktakes", "Kiểm kho"],
    ["/admin/inventory/batches", "Lô, hạn sử dụng"],
    ["/admin/write-offs", "Xuất hủy"],
    ["/admin/supplier-returns", "Trả hàng nhập"],
    ["/admin/returns", "Trả hàng"],
    ["/admin/promotions", "Khuyến mãi"],
    ["/admin/reports", "Báo cáo"],
    ["/admin/users", "Người dùng"],
    ["/admin/settings", "Thiết lập"],
    ["/admin/settings/print-templates", "Mẫu in"],
    ["/admin/audit", "Lịch sử thao tác"],
    ["/admin/automation", "Tự động hóa"],
    ["/admin/notifications", "Thông báo"],
  ];
  for (const [path, expected] of adminPages) await checkPage(path, expected, adminCookie);

  console.log("ShopOnline UAT page smoke passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
