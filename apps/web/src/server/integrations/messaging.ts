import { randomBytes } from "node:crypto";
import type { SecretField } from "@/server/services/integration-service";

/* ------------------------------------------------------------------ */
/* Nhà cung cấp tin nhắn Zalo ZNS / SMS                                 */
/* ------------------------------------------------------------------ */

export const MESSAGE_EVENTS = [
  { id: "ORDER_COMPLETED", label: "Cảm ơn sau khi mua hàng", hint: "Gửi khi đơn bán tại quầy hoặc tại bàn của khách có số điện thoại được thanh toán.", defaultText: "{Ten_Cua_Hang} cam on {Ten_Khach} da mua hang. Don {Ma_Don}: {Tong_Tien}d. Diem hien co: {Diem}." },
  { id: "BIRTHDAY", label: "Chúc mừng sinh nhật", hint: "Gửi bằng nút “Gửi chúc mừng sinh nhật hôm nay” ở màn hình Tin nhắn.", defaultText: "{Ten_Cua_Hang} chuc mung sinh nhat {Ten_Khach}! Hen gap ban tai cua hang." },
] as const;

export type MessageEventId = (typeof MESSAGE_EVENTS)[number]["id"] | "MANUAL";
export type MessageVariables = { Ten_Khach: string; Ten_Cua_Hang: string; Ma_Don?: string; Tong_Tien?: string; Diem?: string };

export type MessagingConfig = {
  events: Record<string, { enabled: boolean; text: string; znsTemplateId: string }>;
};

export type SendRequest = { phone: string; text: string; templateId: string | null; params: Record<string, string>; sandbox: boolean; secrets: Record<string, string>; config: MessagingConfig; providerConfig: Record<string, unknown> };

export type MessagingProvider = {
  id: string;
  name: string;
  channel: "ZNS" | "SMS" | "TEST";
  description: string;
  secretFields: SecretField[];
  /** Cấu hình không bí mật riêng của nhà cung cấp (brandname, OA...). */
  configFields: Array<{ key: string; label: string; placeholder?: string }>;
  connected: boolean;
  send(request: SendRequest): Promise<{ providerRef: string | null }>;
  test(input: { sandbox: boolean; secrets: Record<string, string>; providerConfig: Record<string, unknown> }): Promise<string>;
};

export class MessagingProviderError extends Error {}

/** "0912 345 678", "+84912345678", "84912345678" → "0912345678"; null if not a Vietnamese mobile number. */
export function normalizePhone(value: string | null | undefined) {
  const digits = (value || "").replace(/[^\d+]/g, "").replace(/^\+/, "");
  const local = digits.startsWith("84") ? `0${digits.slice(2)}` : digits;
  return /^0[35789]\d{8}$/.test(local) ? local : null;
}

export function renderMessage(text: string, variables: MessageVariables) {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in variables ? String(variables[name as keyof MessageVariables] ?? "") : match));
}

function requireSecrets(secrets: Record<string, string>, fields: SecretField[]) {
  const missing = fields.filter((field) => !secrets[field.key]).map((field) => field.label);
  if (missing.length) throw new MessagingProviderError(`Thiếu ${missing.join(", ")}. Nhập ở Thiết lập › Tin nhắn Zalo, SMS.`);
}

const testProvider: MessagingProvider = {
  id: "MOCK",
  name: "Hộp thư thử nghiệm",
  channel: "TEST",
  description: "Không gửi tin thật: tin được ghi vào nhật ký như đã gửi, để chạy thử nội dung và quy trình.",
  secretFields: [],
  configFields: [],
  connected: true,
  async send() {
    return { providerRef: `TEST-${randomBytes(5).toString("hex")}` };
  },
  async test() {
    return "Hộp thư thử nghiệm sẵn sàng.";
  },
};

function pendingProvider(input: Omit<MessagingProvider, "connected" | "send" | "test">): MessagingProvider {
  const notConnected = () => new MessagingProviderError(`Chưa kết nối API ${input.name}. Cần tài khoản ${input.name} để hoàn tất kết nối.`);
  return {
    ...input,
    connected: false,
    async send(request) {
      requireSecrets(request.secrets, input.secretFields);
      throw notConnected();
    },
    async test({ secrets }) {
      requireSecrets(secrets, input.secretFields);
      throw notConnected();
    },
  };
}

export const MESSAGING_PROVIDERS: MessagingProvider[] = [
  testProvider,
  pendingProvider({
    id: "ZALO_ZNS",
    name: "Zalo ZNS",
    channel: "ZNS",
    description: "Gửi tin Zalo theo mẫu ZNS đã được Zalo duyệt, qua Zalo Official Account của cửa hàng.",
    secretFields: [{ key: "appId", label: "App ID" }, { key: "secretKey", label: "Secret key", secret: true }, { key: "refreshToken", label: "Refresh token", secret: true }],
    configFields: [{ key: "oaId", label: "Mã Official Account (OA ID)" }],
  }),
  pendingProvider({
    id: "ESMS",
    name: "SMS Brandname (eSMS)",
    channel: "SMS",
    description: "Gửi SMS thương hiệu qua eSMS.vn. Nội dung SMS chăm sóc khách phải đăng ký mẫu với nhà mạng.",
    secretFields: [{ key: "apiKey", label: "API key" }, { key: "secretKey", label: "Secret key", secret: true }],
    configFields: [{ key: "brandname", label: "Brandname", placeholder: "Tên thương hiệu đã đăng ký" }],
  }),
];

export const MESSAGING_PROVIDER_IDS = ["NONE", ...MESSAGING_PROVIDERS.map((provider) => provider.id)];

export function messagingProvider(id: string) {
  return MESSAGING_PROVIDERS.find((provider) => provider.id === id) || null;
}

export function messagingSecretFields(id: string) {
  return messagingProvider(id)?.secretFields || [];
}

export function messagingConfigOf(config: Record<string, unknown>): MessagingConfig {
  const raw = (config.events && typeof config.events === "object" ? config.events : {}) as Record<string, { enabled?: unknown; text?: unknown; znsTemplateId?: unknown }>;
  return {
    events: Object.fromEntries(MESSAGE_EVENTS.map((event) => [event.id, {
      enabled: Boolean(raw[event.id]?.enabled),
      text: typeof raw[event.id]?.text === "string" && raw[event.id].text ? String(raw[event.id].text) : event.defaultText,
      znsTemplateId: typeof raw[event.id]?.znsTemplateId === "string" ? String(raw[event.id].znsTemplateId) : "",
    }])),
  };
}
