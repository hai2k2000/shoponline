import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { openSecrets, sealSecrets } from "@/lib/secret-box";

export type IntegrationKey = "EINVOICE" | "MESSAGING";
export type SecretField = { key: string; label: string; secret?: boolean };

export type IntegrationState = {
  provider: string;
  enabled: boolean;
  sandbox: boolean;
  config: Record<string, unknown>;
  /** Server side only: decrypted secrets (empty when none or unreadable). */
  secrets: Record<string, string>;
  /** Safe for the browser: which secret fields have a stored value. */
  savedSecretKeys: string[];
  /** Secrets were stored but cannot be decrypted (key changed). */
  secretsUnreadable: boolean;
};

export async function getIntegration(db: Prisma.TransactionClient, key: IntegrationKey): Promise<IntegrationState> {
  const row = await db.integrationSetting.findUnique({ where: { key } });
  const secrets = openSecrets(row?.secrets);
  return {
    provider: row?.provider || "NONE",
    enabled: Boolean(row?.enabled),
    sandbox: row?.sandbox ?? true,
    config: (row?.config && typeof row.config === "object" && !Array.isArray(row.config) ? row.config : {}) as Record<string, unknown>,
    secrets: secrets || {},
    savedSecretKeys: Object.entries(secrets || {}).filter(([, value]) => Boolean(value)).map(([name]) => name),
    secretsUnreadable: Boolean(row?.secrets) && !secrets,
  };
}

/**
 * Lưu cấu hình kết nối. secrets: giá trị null = giữ nguyên, "" = xóa, chuỗi khác = thay mới.
 * Chỉ ghi vào nhật ký tên trường đã đổi, không ghi giá trị bí mật.
 */
export async function saveIntegration(
  tx: Prisma.TransactionClient,
  key: IntegrationKey,
  input: { provider: string; enabled: boolean; sandbox: boolean; config: Record<string, unknown>; secrets: Record<string, string | null> },
  options: { providers: string[]; secretFields: (provider: string) => SecretField[]; label: string },
  userId: string,
) {
  if (!options.providers.includes(input.provider)) throw new AdminFormError("VALIDATION_ERROR", "Nhà cung cấp không hợp lệ.");
  if (input.enabled && input.provider === "NONE") throw new AdminFormError("VALIDATION_ERROR", "Chọn nhà cung cấp trước khi bật.");
  const current = await getIntegration(tx, key);
  const allowed = new Set(options.secretFields(input.provider).map((field) => field.key));
  const secrets: Record<string, string> = current.provider === input.provider ? { ...current.secrets } : {};
  const changedSecrets: string[] = [];
  for (const [name, value] of Object.entries(input.secrets)) {
    if (!allowed.has(name) || value === null) continue;
    const trimmed = value.trim();
    if (trimmed) secrets[name] = trimmed;
    else delete secrets[name];
    changedSecrets.push(name);
  }
  for (const name of Object.keys(secrets)) if (!allowed.has(name)) delete secrets[name];
  await tx.integrationSetting.upsert({
    where: { key },
    update: { provider: input.provider, enabled: input.enabled, sandbox: input.sandbox, config: input.config as Prisma.InputJsonObject, secrets: Object.keys(secrets).length ? sealSecrets(secrets) : null, updatedById: userId },
    create: { key, provider: input.provider, enabled: input.enabled, sandbox: input.sandbox, config: input.config as Prisma.InputJsonObject, secrets: Object.keys(secrets).length ? sealSecrets(secrets) : null, updatedById: userId },
  });
  const parts = [
    current.provider !== input.provider ? `nhà cung cấp ${current.provider} → ${input.provider}` : "",
    current.enabled !== input.enabled ? (input.enabled ? "bật" : "tắt") : "",
    current.sandbox !== input.sandbox ? (input.sandbox ? "chuyển sang thử nghiệm" : "chuyển sang chính thức") : "",
    changedSecrets.length ? `đổi thông tin đăng nhập (${changedSecrets.join(", ")})` : "",
  ].filter(Boolean);
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "IntegrationSetting", entityId: key, description: `Cập nhật kết nối ${options.label}${parts.length ? `: ${parts.join(", ")}` : ""}` } });
  return getIntegration(tx, key);
}
