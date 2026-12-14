// Kiểm thử bản mobile nội bộ /m (server `next start -p 3099`, DB local): đăng nhập, quyền theo vai trò, manifest.
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-mobile.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local server only");
const prisma = newPrismaClient();
const stamp = Date.now();
let checks = 0;

function cookieFor(user: { id: string; email: string; role: string }) {
  const body = Buffer.from(JSON.stringify({ userId: user.id, email: user.email, role: user.role, exp: Date.now() + 3_600_000 })).toString("base64url");
  return `shoponline.session=${body}.${createHmac("sha256", process.env.AUTH_SECRET || "").update(body).digest("base64url")}`;
}
const get = (path: string, cookie = "") => fetch(base + path, { redirect: "manual", headers: cookie ? { cookie } : {} });

async function main() {
  const anonymous = await get("/m");
  assert.equal(anonymous.status, 307);
  assert.equal(new URL(anonymous.headers.get("location")!, base).searchParams.get("next"), "/m"); checks++;

  const manifest = await get("/m/manifest.webmanifest");
  assert.equal(manifest.status, 200, "manifest must load without login");
  const json = await manifest.json();
  assert.equal(json.start_url, "/m"); assert.equal(json.display, "standalone"); assert.ok(json.icons.length >= 2); checks++;
  for (const icon of json.icons) assert.equal((await get(icon.src)).status, 200, icon.src);
  checks++;

  // Service worker phải tải được khi chưa đăng nhập, đúng loại JS, thì điện thoại mới cho "Cài ứng dụng".
  const worker = await get("/m-sw.js");
  assert.equal(worker.status, 200, "service worker must load without login");
  assert.match(worker.headers.get("content-type") || "", /javascript/);
  assert.match(await worker.text(), /addEventListener\("fetch"/); checks++;

  // Đăng xuất xoá các trang /m đã lưu để xem offline trên máy.
  const logout = await get("/admin/logout");
  assert.equal(logout.status, 303);
  assert.equal(logout.headers.get("clear-site-data"), '"cache", "storage"');
  assert.equal(logout.headers.get("location"), "/admin/login", "relative redirect (proxy host must not leak)");
  assert.match(logout.headers.get("set-cookie") || "", /shoponline\.session=;/); checks++;

  const users = await Promise.all(["SALES", "WAREHOUSE"].map((role) => prisma.user.create({ data: { name: `Smoke mobile ${role} ${stamp}`, email: `smoke-mobile-${role.toLowerCase()}-${stamp}@shoponline.local`, passwordHash: "not-used", role: role as "SALES" | "WAREHOUSE", status: "ACTIVE" } })));
  const [sales, warehouse] = users;
  try {
    const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN", status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
    for (const [path, text] of [["/m", "Hôm nay"], ["/m/rooms", "Phòng"], ["/m/housekeeping", "Dọn phòng"], ["/m/assets", "Báo hỏng tài sản"]] as const) {
      for (const user of [admin, sales]) {
        const response = await get(path, cookieFor(user));
        assert.equal(response.status, 200, `${user.role} ${path}`);
        const html = await response.text();
        assert.ok(html.includes(text) && html.includes("/m/manifest.webmanifest"), `${user.role} ${path} content`);
        checks++;
      }
      const denied = await get(path, cookieFor(warehouse));
      assert.equal(denied.status, 307, `WAREHOUSE ${path}`);
      assert.equal(new URL(denied.headers.get("location")!, base).pathname, "/admin/dashboard"); checks++;
    }
    // Chi tiết phòng: phòng có thật mở được, mã lạ trả 404.
    const room = await prisma.room.findFirst({ where: { status: "ACTIVE" }, select: { id: true, name: true } });
    if (room) {
      const detail = await get(`/m/rooms/${room.id}`, cookieFor(sales));
      assert.equal(detail.status, 200); assert.ok((await detail.text()).includes(room.name)); checks++;
    }
    assert.equal((await get("/m/rooms/khong-co-phong-nay", cookieFor(sales))).status, 404); checks++;
    // Lễ tân không thấy doanh thu, quản lý thấy.
    assert.ok(!(await (await get("/m", cookieFor(sales))).text()).includes("Doanh thu lưu trú hôm nay")); checks++;
    assert.ok((await (await get("/m", cookieFor(admin))).text()).includes("Doanh thu lưu trú hôm nay")); checks++;
  } finally {
    await prisma.user.updateMany({ where: { id: { in: users.map((user) => user.id) } }, data: { status: "ARCHIVED" } });
  }
  console.log(`mobile: ${checks} checks passed`);
}

main().finally(() => prisma.$disconnect()).catch((error) => { console.error(error); process.exit(1); });
