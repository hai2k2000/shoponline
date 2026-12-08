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

function locationOf(response: Response) {
  return response.headers.get("location") || "";
}

function assertRedirect(response: Response, expectedPath: string, label: string) {
  const location = locationOf(response);
  if (response.status < 300 || response.status >= 400 || !location.includes(expectedPath)) {
    throw new Error(`${label}: expected redirect to ${expectedPath}, got ${response.status} ${location}.`);
  }
}

function assertOk(response: Response, label: string) {
  if (response.status !== 200) throw new Error(`${label}: expected HTTP 200, got ${response.status} ${locationOf(response)}.`);
}

function assertIncludes(body: string, text: string, label: string) {
  if (!body.includes(text)) throw new Error(`${label}: missing "${text}".`);
}

function assertNotIncludes(body: string, text: string, label: string) {
  if (body.includes(text)) throw new Error(`${label}: should not include "${text}".`);
}

async function get(path: string, token?: string) {
  return fetch(`${baseUrl}${path}`, {
    redirect: "manual",
    headers: token ? { cookie: `${sessionCookie}=${token}` } : undefined,
  });
}

async function post(path: string, values: Record<string, string | number | null>, token?: string) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== null) body.set(key, String(value));
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    body,
    redirect: "manual",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...(token ? { cookie: `${sessionCookie}=${token}` } : {}),
    },
  });
}

async function main() {
  const stamp = Date.now().toString().slice(-8);

  const unauthDashboard = await get("/admin/dashboard");
  assertRedirect(unauthDashboard, "/admin/login", "Unauthenticated admin dashboard");
  if (!locationOf(unauthDashboard).includes("next=%2Fadmin%2Fdashboard") && !locationOf(unauthDashboard).includes("next=/admin/dashboard")) {
    throw new Error(`Unauthenticated admin dashboard: missing next param in ${locationOf(unauthDashboard)}.`);
  }

  const admin = await prisma.user.findFirst({ where: { email: "admin@shoponline.local", status: "ACTIVE" } });
  if (!admin) throw new Error("Missing admin user.");
  const adminToken = tokenFor(admin);

  const authedDashboard = await get("/admin/dashboard", adminToken);
  if (authedDashboard.status !== 200) {
    throw new Error(`Authenticated admin dashboard: expected HTTP 200, got ${authedDashboard.status}.`);
  }
  assertOk(await get("/products", adminToken), "Authenticated locked public products page");
  assertOk(await get("/cart", adminToken), "Authenticated locked public cart page");
  assertOk(await get("/checkout", adminToken), "Authenticated locked public checkout page");
  assertOk(await get("/tracking", adminToken), "Authenticated locked public tracking page");

  const tamperedDashboard = await get("/admin/dashboard", `${adminToken.slice(0, -4)}fake`);
  assertRedirect(tamperedDashboard, "/admin/login", "Tampered admin cookie");
  const tamperedProducts = await get("/admin/products", `${adminToken.slice(0, -4)}fake`);
  assertRedirect(tamperedProducts, "/admin/login", "Tampered admin product page cookie");
  const tamperedPublicProducts = await get("/products", `${adminToken.slice(0, -4)}fake`);
  assertRedirect(tamperedPublicProducts, "/admin/login", "Tampered locked public products cookie");
  const tamperedPublicCart = await get("/cart", `${adminToken.slice(0, -4)}fake`);
  assertRedirect(tamperedPublicCart, "/admin/login", "Tampered locked public cart cookie");

  const unauthSettings = await post("/api/admin/settings", { storeName: "ShopOnline", shippingFee: 0 });
  assertRedirect(unauthSettings, "/admin/login", "Unauthenticated settings POST");

  const inactive = await prisma.user.upsert({
    where: { email: `smoke-inactive-${stamp}@shoponline.local` },
    update: { status: "ARCHIVED", role: "ADMIN" },
    create: { name: `Smoke Inactive ${stamp}`, email: `smoke-inactive-${stamp}@shoponline.local`, passwordHash: "not-used", role: "ADMIN", status: "ARCHIVED" },
  });
  const inactiveDashboard = await get("/admin/dashboard", tokenFor(inactive));
  assertRedirect(inactiveDashboard, "/admin/login", "Inactive user cookie");
  const inactiveProducts = await get("/admin/products", tokenFor(inactive));
  assertRedirect(inactiveProducts, "/admin/login", "Inactive user product page cookie");
  const inactivePublicProducts = await get("/products", tokenFor(inactive));
  assertRedirect(inactivePublicProducts, "/admin/login", "Inactive user locked public products cookie");
  const inactivePublicCheckout = await get("/checkout", tokenFor(inactive));
  assertRedirect(inactivePublicCheckout, "/admin/login", "Inactive user locked public checkout cookie");
  const inactiveSettings = await post("/api/admin/settings", { sessionToken: tokenFor(inactive), storeName: "ShopOnline", shippingFee: 0 });
  assertRedirect(inactiveSettings, "/admin/login", "Inactive user session token");
  const inactiveArchiveUser = await post("/api/admin/users/archive", { sessionToken: tokenFor(inactive), id: inactive.id });
  assertRedirect(inactiveArchiveUser, "/admin/login", "Inactive user archive token");
  const inactiveResetPassword = await post("/api/admin/users/password", { sessionToken: tokenFor(inactive), id: inactive.id, password: `AuthSmoke!${stamp}` });
  assertRedirect(inactiveResetPassword, "/admin/login", "Inactive user password token");

  const sales = await prisma.user.upsert({
    where: { email: `smoke-auth-sales-${stamp}@shoponline.local` },
    update: { status: "ACTIVE", role: "SALES" },
    create: { name: `Smoke Auth Sales ${stamp}`, email: `smoke-auth-sales-${stamp}@shoponline.local`, passwordHash: "not-used", role: "SALES", status: "ACTIVE" },
  });
  const salesToken = tokenFor(sales);
  const salesOrders = await get("/admin/orders", salesToken);
  assertOk(salesOrders, "Sales order page");
  const salesDashboard = await get("/admin/dashboard", salesToken);
  assertOk(salesDashboard, "Sales dashboard page");
  const salesDashboardHtml = await salesDashboard.text();
  assertIncludes(salesDashboardHtml, "Đơn hàng", "Sales dashboard navigation");
  assertNotIncludes(salesDashboardHtml, "Kho hàng", "Sales dashboard navigation");
  assertNotIncludes(salesDashboardHtml, "Người dùng", "Sales dashboard navigation");
  const deniedInventory = await get("/admin/inventory", salesToken);
  assertRedirect(deniedInventory, "/admin/dashboard", "Unauthorized inventory page role");
  const deniedUsers = await get("/admin/users", salesToken);
  assertRedirect(deniedUsers, "/admin/dashboard", "Unauthorized users page role");
  const beforeSetting = await prisma.storeSetting.findUnique({ where: { id: "default" } });
  const deniedSettings = await post("/api/admin/settings", { sessionToken: tokenFor(sales), storeName: `Smoke Forbidden ${stamp}`, shippingFee: 0 });
  assertRedirect(deniedSettings, "/admin/settings", "Unauthorized settings role");
  const afterSetting = await prisma.storeSetting.findUnique({ where: { id: "default" } });
  if ((beforeSetting?.storeName || null) !== (afterSetting?.storeName || null)) {
    throw new Error("Unauthorized settings role: limited user changed store settings.");
  }

  console.log("ShopOnline admin auth smoke passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
