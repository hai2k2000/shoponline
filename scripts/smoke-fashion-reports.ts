// Kiểm thử Báo cáo thời trang: tạo dữ liệu qua API thật (server `next start -p 3099`, DB local), so số liệu từng ô.
// Chạy: TSX_TSCONFIG_PATH=apps/web/tsconfig.json npx tsx scripts/smoke-fashion-reports.ts
import "dotenv/config";
import assert from "node:assert/strict";
import { config } from "dotenv";
import { newPrismaClient } from "../apps/web/src/lib/prisma-client";
import { stockHealthReport, variantReport } from "../apps/web/src/server/services/fashion-report-service";

config({ path: "apps/web/.env", quiet: true });
const target = new URL(process.env.DATABASE_URL || "");
assert.ok(["localhost", "127.0.0.1"].includes(target.hostname) && target.port === "5434", "Local database only");
const base = process.env.BASE_URL || "http://localhost:3099";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Local API only");
const prisma = newPrismaClient();
const prefix = `FR${Date.now()}`;
let cookie = "";
let checks = 0;

function check(name: string, run: () => void) {
  run();
  checks++;
  console.log(`PASS ${name}`);
}

async function post(path: string, body: unknown) {
  const response = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, 200, `${path}: ${data.error || response.status}`);
  return data;
}

async function createProduct(name: string, sku: string) {
  const body = new URLSearchParams({ mode: "create", name, sku, status: "ACTIVE", costPrice: "100000", salePrice: "200000", promotionPrice: "", stockQuantity: "0", minStock: "0", sessionToken: cookie.split("=")[1] });
  const response = await fetch(base + "/api/admin/products", { method: "POST", redirect: "manual", headers: { cookie }, body });
  assert.equal(response.status, 303);
  return prisma.product.findUniqueOrThrow({ where: { sku } });
}

const sale = (items: Array<{ productId: string; quantity: number }>, amount: number) => post("/api/admin/pos", {
  items, promotionIds: [], voucherCode: null, surchargeIds: [], customerId: null,
  discount: 0, pointsUsed: 0, paymentMethod: "CASH", amountPaid: amount, cashReceived: amount, reference: null, note: prefix,
});

async function main() {
  const login = await fetch(base + "/admin/login/submit", { method: "POST", redirect: "manual", body: new URLSearchParams({ identifier: "admin", password: process.env.ADMIN_PASSWORD || "" }) });
  assert.equal(login.status, 303, "Admin login must succeed");
  cookie = login.headers.getSetCookie().find((value) => value.startsWith("shoponline.session="))!.split(";")[0];

  const parent = await createProduct(`${prefix} Áo thun`, `${prefix}-AO`);
  await post("/api/admin/products/variants", { productId: parent.id, attributes: [{ name: "Màu", values: ["Đỏ", "Xanh"] }, { name: "Size", values: ["S", "M"] }] });
  const variants = await prisma.product.findMany({ where: { parentId: parent.id }, select: { id: true, attributes: true } });
  const pick = (color: string, size: string) => variants.find((item) => { const attrs = item.attributes as Record<string, string>; return attrs["Màu"] === color && attrs["Size"] === size; })!.id;
  const [redS, redM, blueS, blueM] = [pick("Đỏ", "S"), pick("Đỏ", "M"), pick("Xanh", "S"), pick("Xanh", "M")];
  check("Tạo 4 biến thể Màu × Size", () => assert.equal(variants.length, 4));

  const idle = await createProduct(`${prefix} Váy tồn`, `${prefix}-VAY`);
  await post("/api/admin/purchases/save", { action: "save", items: [{ productId: redS, quantity: 10, costPrice: 100000 }, { productId: redM, quantity: 5, costPrice: 100000 }, { productId: blueS, quantity: 3, costPrice: 100000 }, { productId: idle.id, quantity: 5, costPrice: 150000 }], receive: { paidAmount: 2_550_000, fund: "CASH" } });
  await prisma.product.update({ where: { id: blueS }, data: { minStock: 5 } });

  const first = (await sale([{ productId: redS, quantity: 4 }, { productId: blueS, quantity: 1 }], 1_000_000)).sale;
  await sale([{ productId: redM, quantity: 2 }], 400_000);
  const redLine = await prisma.orderItem.findFirstOrThrow({ where: { orderId: first.orderId, productId: redS } });
  await post("/api/admin/pos/returns", { orderId: first.orderId, items: [{ orderItemId: redLine.id, quantity: 1 }], reason: prefix, fee: 0, refundMethod: "CASH", allowExpired: false, note: null });

  const today = { gte: new Date(Date.now() - 3_600_000), lt: new Date(Date.now() + 3_600_000) };
  const report = await variantReport(prisma, today, null, parent.id);
  const matrix = report.selected!.matrix;
  const cell = (values: number[][], color: string, size: string) => values[matrix.rows.indexOf(color)][matrix.cols.indexOf(size)];
  check("Bảng chéo lấy Màu làm hàng, Size làm cột", () => {
    assert.equal(matrix.rowKey, "Màu");
    assert.equal(matrix.colKey, "Size");
    assert.deepEqual([...matrix.rows].sort(), ["Xanh", "Đỏ"].sort());
    assert.deepEqual([...matrix.cols].sort(), ["M", "S"]);
  });
  check("Số lượng bán từng ô đã trừ hàng trả (Đỏ S 3, Đỏ M 2, Xanh S 1, Xanh M 0)", () => {
    assert.equal(cell(matrix.sold, "Đỏ", "S"), 3);
    assert.equal(cell(matrix.sold, "Đỏ", "M"), 2);
    assert.equal(cell(matrix.sold, "Xanh", "S"), 1);
    assert.equal(cell(matrix.sold, "Xanh", "M"), 0);
  });
  check("Tồn từng ô (Đỏ S 7, Đỏ M 3, Xanh S 2, Xanh M 0)", () => {
    assert.equal(cell(matrix.stock, "Đỏ", "S"), 7);
    assert.equal(cell(matrix.stock, "Đỏ", "M"), 3);
    assert.equal(cell(matrix.stock, "Xanh", "S"), 2);
    assert.equal(cell(matrix.stock, "Xanh", "M"), 0);
  });
  const parentRow = report.parents.find((row) => row.id === parent.id)!;
  check("Dòng hàng cha: 4 biến thể, bán 6, tồn 12", () => assert.deepEqual([parentRow.variants, parentRow.sold, parentRow.stock], [4, 6, 12]));

  const health = await stockHealthReport(prisma, null, 30);
  const row = (id: string) => health.find((item) => item.productId === id)!;
  check("Hàng cha không vào báo cáo tồn (tồn nằm ở biến thể)", () => assert.equal(health.some((item) => item.productId === parent.id), false));
  check("Đỏ S: bán 3/30 ngày, còn đủ 70 ngày, bình thường", () => {
    assert.equal(row(redS).sold, 3);
    assert.equal(Math.round(row(redS).daysLeft!), 70);
    assert.equal(row(redS).status, "OK");
    assert.ok(row(redS).lastSoldAt);
  });
  check("Xanh S dưới định mức (tồn 2 < 5), Xanh M hết hàng", () => {
    assert.equal(row(blueS).status, "LOW");
    assert.equal(row(blueM).status, "OUT");
  });
  const idleCost = Number((await prisma.product.findUniqueOrThrow({ where: { id: idle.id } })).costPrice);
  check("Hàng không bán: chưa có ngày bán, giá trị tồn = 5 × giá vốn", () => {
    const item = row(idle.id);
    assert.equal(item.sold, 0);
    assert.equal(item.daysLeft, null);
    assert.equal(item.lastSoldAt, null);
    assert.equal(idleCost, 150000);
    assert.equal(item.stockValue, 5 * idleCost);
  });

  const branch = await prisma.branch.findFirstOrThrow({ where: { isDefault: true } });
  const byBranch = await variantReport(prisma, today, branch.id, parent.id);
  check("Lọc theo chi nhánh mặc định cho cùng số liệu", () => assert.deepEqual(byBranch.selected!.matrix.stock, matrix.stock));

  for (const view of ["variants", "slow", "forecast"]) {
    const response = await fetch(`${base}/admin/reports/fashion?view=${view}`, { headers: { cookie } });
    const html = await response.text();
    check(`Trang báo cáo thời trang (${view}) mở được`, () => { assert.equal(response.status, 200); assert.ok(html.includes("Báo cáo thời trang")); });
  }
  console.log(`Fashion reports: ${checks} checks passed`);
}

main()
  .catch((error) => { console.error(`FAIL ${error.message}`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
