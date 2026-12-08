import "dotenv/config";
import bcrypt from "bcryptjs";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3002";
const prisma = newPrismaClient();
const blockedAdminPasswords = ["123456", "ShopOnline@2026"];
const blockedAdminPasswordKeys = new Set(blockedAdminPasswords.map((password) => password.toLowerCase()));

async function fetchRaw(path: string, redirect: RequestRedirect = "follow") {
  const response = await fetch(`${baseUrl}${path}`, { redirect });
  const text = await response.text();
  return { response, text };
}

function assertIncludes(body: string, text: string, label: string) {
  if (!body.includes(text)) throw new Error(`${label}: missing "${text}".`);
}

function assertNotIncludes(body: string, text: string, label: string) {
  if (body.includes(text)) throw new Error(`${label}: still includes "${text}".`);
}

async function main() {
  const authSecret = process.env.AUTH_SECRET || "";
  if (!authSecret || authSecret === "change-this-before-production" || authSecret.length < 32) {
    throw new Error("AUTH_SECRET must be set to a strong production value.");
  }
  const adminPassword = (process.env.ADMIN_PASSWORD || "").trim();
  if (adminPassword && adminPassword.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }
  if (blockedAdminPasswordKeys.has(adminPassword.toLowerCase())) {
    throw new Error("ADMIN_PASSWORD must not use the default setup password.");
  }

  const root = await fetchRaw("/", "manual");
  if (root.response.status !== 307) throw new Error(`Root lock: expected HTTP 307, got ${root.response.status}.`);
  const location = root.response.headers.get("location") || "";
  if (!location.includes("/admin/login")) throw new Error(`Root lock: expected redirect to admin login, got "${location}".`);
  if (!location.includes("next=%2Fadmin%2Fdashboard")) throw new Error(`Root lock: expected dashboard next target, got "${location}".`);

  const login = await fetchRaw("/admin/login");
  if (login.response.status !== 200) throw new Error(`/admin/login failed HTTP ${login.response.status}: ${login.text.slice(0, 300)}`);
  assertIncludes(login.text, "ShopOnline Admin", "Admin login");
  assertIncludes(login.text, "Đăng nhập quản trị", "Admin login");
  assertNotIncludes(login.text, "Về website", "Admin login locked public link");
  for (const defaultPassword of blockedAdminPasswords) {
    assertNotIncludes(login.text, defaultPassword, "Admin login default password guard");
  }
  for (const broken of ["??ng", "qu?n", "D?ng", "V? website", "m?t kh?u", "T?i kho?n"]) {
    assertNotIncludes(login.text, broken, "Admin login mojibake check");
  }

  const admin = await prisma.user.findUnique({ where: { email: "admin@shoponline.local" } });
  if (!admin || admin.status !== "ACTIVE") throw new Error("Default admin account is missing or inactive.");
  for (const defaultPassword of blockedAdminPasswords) {
    if (await bcrypt.compare(defaultPassword, admin.passwordHash)) {
      throw new Error(`Default admin account still uses blocked password "${defaultPassword}".`);
    }
  }

  const health = await fetchRaw("/api/health");
  if (health.response.status !== 200) throw new Error(`/api/health failed HTTP ${health.response.status}: ${health.text.slice(0, 300)}`);
  assertIncludes(health.text, "\"ok\":true", "Health endpoint");

  console.log("ShopOnline readiness smoke passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
