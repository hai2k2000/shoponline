import { randomBytes } from "node:crypto";
import type { SecretField } from "@/server/services/integration-service";

/* ------------------------------------------------------------------ */
/* Nhà cung cấp hóa đơn điện tử                                         */
/* ------------------------------------------------------------------ */

export type EInvoiceConfig = {
  /** Mã số thuế người bán. */
  sellerTaxCode: string;
  /** Mẫu số hóa đơn, ví dụ "1" (GTGT) hoặc "2" (bán hàng). */
  templateCode: string;
  /** Ký hiệu hóa đơn, ví dụ "C26TAA". */
  series: string;
  /** VAT = hóa đơn GTGT; SALES = hóa đơn bán hàng (không tách thuế). */
  invoiceType: "VAT" | "SALES";
  /** Thuế suất GTGT (%), giá bán đã gồm thuế. */
  vatRate: number;
};

export type EInvoiceIssueRequest = {
  invoiceId: string;
  orderCode: string;
  issuedAt: Date;
  buyer: { name: string | null; taxCode: string | null; address: string | null; email: string | null; phone: string | null };
  lines: Array<{ name: string; unit: string; quantity: number; unitPrice: number; amount: number }>;
  /** Tiền trước thuế, tiền thuế và tổng thanh toán (đồng). */
  amount: number;
  vatRate: number | null;
  vatAmount: number;
  totalAmount: number;
  paymentMethod: string;
  config: EInvoiceConfig;
  sandbox: boolean;
  secrets: Record<string, string>;
  /** Số thứ tự kế tiếp trong ký hiệu (dùng cho nhà cung cấp thử nghiệm nội bộ). */
  nextSequence: number;
};

export type EInvoiceIssueResult = { invoiceNo: string; lookupCode: string | null; providerRef: string | null };

export type EInvoiceProvider = {
  id: string;
  name: string;
  /** Mô tả ngắn hiện ở màn hình thiết lập. */
  description: string;
  secretFields: SecretField[];
  /** true khi đã có mã kết nối thật tới nhà cung cấp. */
  connected: boolean;
  test(input: { sandbox: boolean; secrets: Record<string, string>; config: EInvoiceConfig }): Promise<string>;
  issue(request: EInvoiceIssueRequest): Promise<EInvoiceIssueResult>;
  cancel(input: { providerRef: string | null; invoiceNo: string | null; reason: string; sandbox: boolean; secrets: Record<string, string>; config: EInvoiceConfig }): Promise<void>;
};

export class EInvoiceProviderError extends Error {}

function requireSecrets(secrets: Record<string, string>, fields: SecretField[]) {
  const missing = fields.filter((field) => !secrets[field.key]).map((field) => field.label);
  if (missing.length) throw new EInvoiceProviderError(`Thiếu ${missing.join(", ")}. Nhập ở Thiết lập › Hóa đơn điện tử.`);
}

/** Nhà cung cấp thử nghiệm nội bộ: cấp số hóa đơn giả để chạy thử quy trình, không gửi đi đâu. */
const mockProvider: EInvoiceProvider = {
  id: "MOCK",
  name: "Thử nghiệm nội bộ",
  description: "Cấp số hóa đơn giả ngay trong hệ thống để chạy thử quy trình. Hóa đơn không có giá trị pháp lý và không gửi tới cơ quan thuế.",
  secretFields: [],
  connected: true,
  async test() {
    return "Kết nối thử nghiệm nội bộ sẵn sàng.";
  },
  async issue(request) {
    return {
      invoiceNo: String(request.nextSequence).padStart(8, "0"),
      lookupCode: randomBytes(6).toString("hex").toUpperCase(),
      providerRef: `MOCK-${request.invoiceId}`,
    };
  },
  async cancel() {
    // Nothing to call.
  },
};

/**
 * Nhà cung cấp thật: khung đã có (cấu hình, mã hóa tài khoản, quy trình phát hành, hủy, thử lại),
 * phần gọi API sẽ viết khi có tài khoản thử nghiệm của cửa hàng.
 */
function pendingProvider(id: string, name: string, secretFields: SecretField[]): EInvoiceProvider {
  const notConnected = () => new EInvoiceProviderError(`Chưa kết nối API ${name}. Cần tài khoản thử nghiệm của ${name} để hoàn tất kết nối.`);
  return {
    id,
    name,
    description: `Phát hành hóa đơn qua ${name}. Cần tài khoản do ${name} cấp (môi trường thử nghiệm trước, chính thức sau).`,
    secretFields,
    connected: false,
    async test({ secrets }) {
      requireSecrets(secrets, secretFields);
      throw notConnected();
    },
    async issue(request) {
      requireSecrets(request.secrets, secretFields);
      throw notConnected();
    },
    async cancel() {
      throw notConnected();
    },
  };
}

export const EINVOICE_PROVIDERS: EInvoiceProvider[] = [
  mockProvider,
  pendingProvider("VIETTEL", "Viettel S-Invoice", [{ key: "username", label: "Tên đăng nhập" }, { key: "password", label: "Mật khẩu", secret: true }]),
  pendingProvider("VNPT", "VNPT Invoice", [{ key: "username", label: "Tài khoản dịch vụ" }, { key: "password", label: "Mật khẩu dịch vụ", secret: true }, { key: "accountName", label: "Tài khoản quản trị" }, { key: "accountPassword", label: "Mật khẩu quản trị", secret: true }]),
  pendingProvider("MISA", "MISA meInvoice", [{ key: "appId", label: "App ID" }, { key: "username", label: "Tên đăng nhập" }, { key: "password", label: "Mật khẩu", secret: true }]),
  pendingProvider("BKAV", "BKAV eHoadon", [{ key: "partnerGuid", label: "Partner GUID" }, { key: "partnerToken", label: "Partner token", secret: true }]),
];

export const EINVOICE_PROVIDER_IDS = ["NONE", ...EINVOICE_PROVIDERS.map((provider) => provider.id)];

export function einvoiceProvider(id: string) {
  return EINVOICE_PROVIDERS.find((provider) => provider.id === id) || null;
}

export function einvoiceSecretFields(id: string) {
  return einvoiceProvider(id)?.secretFields || [];
}

export function einvoiceConfigOf(config: Record<string, unknown>): EInvoiceConfig {
  const vatRate = Number(config.vatRate);
  return {
    sellerTaxCode: String(config.sellerTaxCode || ""),
    templateCode: String(config.templateCode || "1"),
    series: String(config.series || ""),
    invoiceType: config.invoiceType === "SALES" ? "SALES" : "VAT",
    vatRate: [0, 5, 8, 10].includes(vatRate) ? vatRate : 8,
  };
}

/** Tách tiền trước thuế và thuế từ tổng tiền đã gồm thuế. */
export function splitVat(total: number, config: EInvoiceConfig) {
  if (config.invoiceType === "SALES") return { amount: total, vatRate: null, vatAmount: 0, totalAmount: total };
  const amount = Math.round(total / (1 + config.vatRate / 100));
  return { amount, vatRate: config.vatRate, vatAmount: total - amount, totalAmount: total };
}
