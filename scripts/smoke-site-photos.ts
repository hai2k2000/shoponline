// Kiểm thử Thiết lập > Trang công khai: tải ảnh, sửa, đổi thứ tự, xóa, nội dung, trang khách đọc từ DB (server 3099, DB local, ngành HOMESTAY).
// Chạy: set -a; . <(tr -d '\r' < apps/web/.env); set +a; TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-site-photos.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import sharp from "sharp";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";

const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
let checks = 0;
const check = (name: string, ok: boolean) => { assert.ok(ok, name); checks++; console.log(`PASS ${name}`); };

function tokenFor(user: { id: string; email: string; role: string }) {
  const body = Buffer.from(JSON.stringify({ userId: user.id, email: user.email, role: user.role, exp: Date.now() + 3600_000 })).toString("base64url");
  return `${body}.${createHmac("sha256", process.env.AUTH_SECRET || "").update(body).digest("base64url")}`;
}

async function main() {
  const admin = await prisma.user.findFirstOrThrow({ where: { email: "admin@shoponline.local", status: "ACTIVE" } });
  const cookie = `shoponline.session=${tokenFor(admin)}`;
  const type = await prisma.roomType.findFirstOrThrow({ where: { status: "ACTIVE" }, orderBy: { priceNight: "asc" } });
  const before = await prisma.storeSetting.findUniqueOrThrow({ where: { id: "default" }, select: { publicIntro: true, publicAround: true, publicRules: true } });
  const created: string[] = [];
  const webp = (color: string, w: number) => sharp({ create: { width: w, height: Math.round(w * 0.75), channels: 3, background: color } }).webp().toBuffer();
  const upload = async (fields: Record<string, string>, file: Buffer, auth = cookie) => {
    const body = new FormData();
    body.set("file", new Blob([new Uint8Array(file)], { type: "image/webp" }), "a.webp");
    body.set("thumb", new Blob([new Uint8Array(await webp("#888", 64))], { type: "image/webp" }), "t.webp");
    for (const [k, v] of Object.entries({ width: "800", height: "600", ...fields })) body.set(k, v);
    const response = await fetch(`${base}/api/admin/site-photos`, { method: "POST", body, headers: auth ? { cookie: auth } : {} });
    const data = await response.json() as { id?: string; error?: string };
    if (data.id) created.push(data.id);
    return { status: response.status, data };
  };
  const json = async (body: unknown) => (await fetch(`${base}/api/admin/site-photos`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) })).status;

  try {
    check("chưa đăng nhập không tải được", (await upload({ kind: "GALLERY" }, await webp("#2a6", 200), "")).status === 403);
    check("ảnh không phải WebP bị chặn", (await upload({ kind: "GALLERY" }, await sharp({ create: { width: 50, height: 50, channels: 3, background: "#000" } }).png().toBuffer())).status === 400);
    check("ảnh phòng phải có hạng phòng", (await upload({ kind: "ROOM" }, await webp("#2a6", 200))).status === 422);
    const a = await upload({ kind: "GALLERY", alt: "Ảnh thử A" }, await webp("#2a6", 200));
    const b = await upload({ kind: "GALLERY", alt: "Ảnh thử B" }, await webp("#a62", 200));
    const r = await upload({ kind: "ROOM", roomTypeId: type.id, alt: "Ảnh phòng thử" }, await webp("#26a", 200));
    check("tải ảnh chung và ảnh phòng", a.status === 200 && b.status === 200 && r.status === 200);
    const img = await fetch(`${base}/api/public/photos/${a.data.id}`);
    check("ảnh công khai trả WebP, cache lâu", img.status === 200 && img.headers.get("content-type") === "image/webp" && (img.headers.get("cache-control") || "").includes("immutable"));
    check("ảnh nhỏ riêng", (await (await fetch(`${base}/api/public/photos/${a.data.id}?s=thumb`)).arrayBuffer()).byteLength < (await (await fetch(`${base}/api/public/photos/${a.data.id}`)).arrayBuffer()).byteLength);

    let html = await (await fetch(`${base}/`)).text();
    const first = html.indexOf(`/api/public/photos/${a.data.id}`), second = html.indexOf(`/api/public/photos/${b.data.id}`);
    check("trang khách dùng ảnh tải lên, đúng thứ tự", first > 0 && second > first && html.includes(`/api/public/photos/${r.data.id}`));
    check("đổi thứ tự", (await json({ action: "move", id: b.data.id, direction: "up" })) === 200);
    html = await (await fetch(`${base}/`)).text();
    check("trang khách theo thứ tự mới", html.indexOf(`/api/public/photos/${b.data.id}`) < html.indexOf(`/api/public/photos/${a.data.id}`));
    check("sửa mô tả và nhóm", (await json({ action: "update", id: a.data.id, alt: "Ảnh quanh thử", kind: "AROUND", roomTypeId: null })) === 200
      && (await prisma.sitePhoto.findUniqueOrThrow({ where: { id: a.data.id! } })).kind === "AROUND");
    check("sửa nội dung", (await json({ action: "content", intro: "Đoạn giới thiệu thử nghiệm.", around: "Quanh thử nghiệm.", rules: "Thú cưng: Không nhận thú cưng" })) === 200);
    html = await (await fetch(`${base}/`)).text();
    check("trang khách hiện nội dung mới", html.includes("Đoạn giới thiệu thử nghiệm.") && html.includes("Quanh thử nghiệm.") && html.includes("Không nhận thú cưng"));
    check("nhân viên xem trước trang khách", (await fetch(`${base}/?xem=khach`, { headers: { cookie }, redirect: "manual" })).status === 200);
    check("xóa ảnh có ghi log", (await json({ action: "delete", id: b.data.id })) === 200
      && Boolean(await prisma.activityLog.findFirst({ where: { entityType: "SitePhoto", entityId: b.data.id, action: "DELETE" } })));
  } finally {
    await prisma.sitePhoto.deleteMany({ where: { id: { in: created } } });
    await prisma.activityLog.deleteMany({ where: { OR: [{ entityType: "SitePhoto", entityId: { in: created } }, { entityType: "StoreSetting", description: "Sửa nội dung trang công khai", createdAt: { gte: new Date(Date.now() - 600_000) } }] } });
    await prisma.storeSetting.update({ where: { id: "default" }, data: before });
  }
  console.log(`OK ${checks} checks`);
}

main().finally(() => prisma.$disconnect());
