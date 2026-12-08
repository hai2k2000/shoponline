import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Mã hóa thông tin bí mật của kết nối bên ngoài (mật khẩu, khóa API) trước khi lưu DB.
 * Khóa lấy từ INTEGRATION_SECRET, nếu không có thì từ AUTH_SECRET. Đổi khóa thì phải nhập lại thông tin.
 */
function key() {
  const source = process.env.INTEGRATION_SECRET || process.env.AUTH_SECRET || "";
  if (source.length < 32) throw new Error("INTEGRATION_SECRET or AUTH_SECRET must be at least 32 characters.");
  return createHash("sha256").update(`shoponline-integrations:${source}`).digest();
}

export function sealSecrets(value: Record<string, string>): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** null when nothing is stored or the key changed (the user must enter the secrets again). */
export function openSecrets(sealed: string | null | undefined): Record<string, string> | null {
  if (!sealed) return null;
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const text = Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : null;
  } catch {
    return null;
  }
}
