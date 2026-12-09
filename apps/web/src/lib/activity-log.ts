// Shared vocabulary for the "Lịch sử thao tác" (activity log) screen.
// Raw `action` / `entityType` values stay as written by services; this file maps them
// to the KiotViet-style groups shown to operators.

export type ActivityChange = { field: string; label: string; from: string | null; to: string | null };

export const ACTION_KINDS = [
  { value: "CREATE", label: "Thêm mới" },
  { value: "UPDATE", label: "Cập nhật" },
  { value: "DELETE", label: "Xóa" },
  { value: "CANCEL", label: "Hủy" },
  { value: "IMPORT", label: "Import" },
  { value: "EXPORT_FILE", label: "Xuất file" },
  { value: "LOGIN", label: "Đăng nhập" },
  { value: "LOGOUT", label: "Đăng xuất" },
] as const;

export type ActionKind = (typeof ACTION_KINDS)[number]["value"];

export const SYSTEM_FEATURE = "__system";

const featureLabels: Record<string, string> = {
  Category: "Danh mục hàng hóa",
  Customer: "Khách hàng",
  CustomerTimeline: "Chăm sóc khách hàng",
  Debt: "Công nợ",
  Expense: "Chi phí",
  Inventory: "Kho hàng",
  Notification: "Thông báo",
  Order: "Đơn hàng",
  PaymentTransaction: "Thanh toán",
  Product: "Hàng hóa",
  ProductImage: "Ảnh hàng hóa",
  Promotion: "Khuyến mãi",
  PurchaseOrder: "Nhập hàng",
  CashVoucher: "Sổ quỹ",
  CustomerGroup: "Nhóm khách hàng",
  PrintTemplate: "Mẫu in",
  Stocktake: "Kiểm kho",
  StockTransfer: "Chuyển hàng",
  WriteOff: "Xuất hủy",
  InternalUse: "Xuất dùng nội bộ",
  WorkShift: "Ca làm",
  WorkSchedule: "Lịch làm việc, chấm công",
  Payroll: "Bảng lương",
  DiningArea: "Khu vực phòng bàn",
  DiningTable: "Phòng bàn",
  TableOrder: "Gọi món tại bàn",
  EInvoice: "Hóa đơn điện tử",
  IntegrationSetting: "Kết nối dịch vụ",
  MessageLog: "Tin nhắn Zalo, SMS",
  Production: "Sản xuất",
  Reservation: "Đặt bàn",
  CommissionTable: "Bảng hoa hồng",
  PayrollSetting: "Thiết lập lương",
  Holiday: "Ngày lễ",
  SalaryComponent: "Phụ cấp, giảm trừ",
  Surcharge: "Thu khác",
  DishOptionGroup: "Ghi chú món",
  SupplierReturn: "Trả hàng nhập",
  RefundTransaction: "Hoàn tiền",
  Report: "Báo cáo",
  ReturnRequest: "Trả hàng",
  Shipment: "Vận chuyển",
  StoreSetting: "Thiết lập cửa hàng",
  Supplier: "Nhà cung cấp",
  User: "Quản lý người dùng",
  ActivityLog: "Lịch sử thao tác",
  System: "Hệ thống",
};

export function featureLabel(entityType: string) {
  return featureLabels[entityType] || entityType;
}

export function isSystemAction(action: string) {
  return action === "LOGIN" || action === "LOGOUT";
}

/** Feature shown in the "Tính năng" column. Login/logout belong to "Hệ thống" like KiotViet. */
export function displayFeature(action: string, entityType: string) {
  return isSystemAction(action) ? "Hệ thống" : featureLabel(entityType);
}

export function actionKind(action: string): ActionKind {
  const value = action.toUpperCase();
  if (value === "LOGIN") return "LOGIN";
  if (value === "LOGOUT") return "LOGOUT";
  if (value === "EXPORT_FILE") return "EXPORT_FILE";
  if (value === "IMPORT" || value.startsWith("IMPORT_FILE")) return "IMPORT";
  if (value.startsWith("CREATE") || value === "PUBLIC_CHECKOUT" || value === "SEED") return "CREATE";
  if (value.startsWith("ARCHIVE") || value.startsWith("DELETE")) return "DELETE";
  if (value.startsWith("CANCEL") || value === "CLOSE") return "CANCEL";
  return "UPDATE";
}

export function actionKindLabel(action: string) {
  const kind = actionKind(action);
  return ACTION_KINDS.find((item) => item.value === kind)?.label || action;
}

function normalize(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && value && "toNumber" in value && typeof (value as { toNumber: unknown }).toNumber === "function") {
    return String((value as { toNumber: () => number }).toNumber());
  }
  return String(value);
}

/** Field-level diff between two records, limited to the labelled fields. */
export function diffChanges(before: Record<string, unknown> | null | undefined, after: Record<string, unknown>, fields: Record<string, string>): ActivityChange[] {
  if (!before) return [];
  const changes: ActivityChange[] = [];
  for (const [field, label] of Object.entries(fields)) {
    const from = normalize(before[field]);
    const to = normalize(after[field]);
    if (from !== to) changes.push({ field, label, from, to });
  }
  return changes;
}

export function parseChanges(value: unknown): ActivityChange[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({ field: String(item.field ?? ""), label: String(item.label ?? item.field ?? ""), from: item.from == null ? null : String(item.from), to: item.to == null ? null : String(item.to) }));
}

export function formatChangeValue(value: string | null) {
  if (value === null) return "(trống)";
  if (value === "true") return "Bật";
  if (value === "false") return "Tắt";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value)) {
    return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
  }
  if (/^-?\d+(\.\d+)?$/.test(value) && value.length < 16) return new Intl.NumberFormat("vi-VN").format(Number(value));
  return value;
}

export function clientIpFromHeaders(headers: Pick<Headers, "get">) {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = headers.get("x-real-ip")?.trim();
  return realIp ? realIp.slice(0, 64) : null;
}
