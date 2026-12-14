import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { code128Svg, isCode128Text } from "@/lib/barcode";
import { escapeHtml } from "@/lib/print-templates";
import { prisma } from "@/lib/prisma";
import { adminFeatureResponse } from "@/lib/admin-feature";

/** Khổ tem: giấy A4 nhiều cột, cuộn 2 tem 35×22mm, hoặc tem đơn 50×30mm. */
const LAYOUTS = {
  A4: { label: "Giấy A4 (3 cột × 10 hàng)", page: "A4", margin: "8mm 6mm", columns: 3, width: "64mm", height: "27mm" },
  ROLL2: { label: "Cuộn 2 tem 35×22mm", page: "72mm 22mm", margin: "0", columns: 2, width: "35mm", height: "22mm" },
  SINGLE: { label: "Tem đơn 50×30mm", page: "50mm 30mm", margin: "0", columns: 1, width: "50mm", height: "30mm" },
} as const;
type LayoutKey = keyof typeof LAYOUTS;
const MAX_LABELS = 1000;

const money = (value: number) => `${new Intl.NumberFormat("vi-VN").format(value)}đ`;

function attributeText(attributes: unknown) {
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return "";
  return Object.values(attributes as Record<string, unknown>).filter((value) => typeof value === "string" && value).join(" / ");
}

/**
 * Trang in tem mã vạch (Code 128) cho danh sách hàng: ?items=id:sốTem,id:sốTem&layout=A4|ROLL2|SINGLE&price=0|1.
 * Trang HTML độc lập có CSP, giống trang in chứng từ.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.status !== "ACTIVE") return new NextResponse("Phiên đăng nhập đã hết hạn.", { status: 401 });
  if (!canReadAdminPage(user.role, "products:read")) return new NextResponse("Bạn không có quyền in tem hàng hóa.", { status: 403 });
  const featureResponse = await adminFeatureResponse("barcodeLabels");
  if (featureResponse) return featureResponse;

  const params = request.nextUrl.searchParams;
  const layoutKey = (params.get("layout") || "A4") as LayoutKey;
  const layout = LAYOUTS[layoutKey];
  if (!layout) return new NextResponse("Khổ tem không hợp lệ.", { status: 400 });
  const showPrice = params.get("price") !== "0";
  const showStore = params.get("store") !== "0";

  const wanted = new Map<string, number>();
  for (const part of (params.get("items") || "").split(",").slice(0, 200)) {
    const [id, qty] = part.split(":");
    const count = Math.min(Math.max(Math.trunc(Number(qty ?? 1)) || 0, 0), MAX_LABELS);
    if (id && /^[\w-]{1,64}$/.test(id) && count > 0) wanted.set(id, (wanted.get(id) || 0) + count);
  }
  if (!wanted.size) return new NextResponse("Chưa chọn hàng cần in tem.", { status: 400 });

  const [products, setting] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: [...wanted.keys()] } }, select: { id: true, name: true, sku: true, barcode: true, salePrice: true, promotionPrice: true, attributes: true } }),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { storeName: true } }),
  ]);
  const byId = new Map(products.map((product) => [product.id, product]));
  const storeName = setting?.storeName || "ShopOnline";

  const labels: string[] = [];
  for (const [id, count] of wanted) {
    const product = byId.get(id);
    if (!product) continue;
    const code = product.barcode || product.sku;
    const price = Number(product.promotionPrice ?? product.salePrice);
    const attrs = attributeText(product.attributes);
    const bars = isCode128Text(code) ? code128Svg(code, { className: "bars" }) : "";
    const one = `<div class="label">
  ${showStore ? `<div class="store">${escapeHtml(storeName)}</div>` : ""}
  <div class="name">${escapeHtml(product.name)}</div>
  ${attrs ? `<div class="attrs">${escapeHtml(attrs)}</div>` : ""}
  ${bars}
  <div class="code">${escapeHtml(code)}</div>
  ${showPrice ? `<div class="price">${money(price)}</div>` : ""}
</div>`;
    for (let index = 0; index < count && labels.length < MAX_LABELS; index += 1) labels.push(one);
  }
  if (!labels.length) return new NextResponse("Không tìm thấy hàng cần in tem.", { status: 404 });

  const nonce = randomBytes(16).toString("base64");
  const autoPrint = params.get("auto") !== "0";
  const base = new URLSearchParams(params);
  base.set("auto", "0");
  const layoutLinks = (Object.keys(LAYOUTS) as LayoutKey[])
    .map((key) => {
      base.set("layout", key);
      return key === layoutKey ? `<b>${escapeHtml(LAYOUTS[key].label)}</b>` : `<a href="/api/admin/print/labels?${escapeHtml(base.toString())}">${escapeHtml(LAYOUTS[key].label)}</a>`;
    })
    .join(" · ");

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>In tem mã vạch</title>
<style>
  @page { size: ${layout.page}; margin: ${layout.margin}; }
  html, body { margin: 0; background: #fff; font-family: Arial, sans-serif; color: #000; }
  .toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; padding: 10px 16px; border-bottom: 1px solid #ddd; font-size: 14px; background: #f8fafc; }
  .toolbar a { color: #0f766e; }
  .toolbar button { margin-left: auto; padding: 6px 16px; border: 0; border-radius: 6px; background: #0f766e; color: #fff; font-weight: bold; cursor: pointer; }
  .sheet { display: grid; grid-template-columns: repeat(${layout.columns}, ${layout.width}); gap: 0 2mm; justify-content: center; padding: 8px 0; }
  .label { box-sizing: border-box; width: ${layout.width}; height: ${layout.height}; padding: 1.2mm 1.5mm; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; break-inside: avoid; }
  .store { font-size: 6.5pt; font-weight: bold; text-transform: uppercase; white-space: nowrap; overflow: hidden; max-width: 100%; }
  .name { font-size: 7pt; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
  .attrs { font-size: 6.5pt; }
  .bars { width: 92%; height: ${layoutKey === "ROLL2" ? "6.5mm" : "8mm"}; margin-top: 0.6mm; }
  .code { font-size: 6.5pt; letter-spacing: 0.3px; }
  .price { font-size: 8.5pt; font-weight: bold; }
  @media screen { .label { outline: 1px dashed #cbd5e1; } }
  @media print { .no-print { display: none !important; } .sheet { padding: 0; } }
</style>
</head>
<body>
<div class="no-print toolbar">
  <strong>In tem mã vạch</strong>
  <span>${labels.length} tem · ${layoutLinks}</span>
  <button id="print-now" type="button">In</button>
</div>
<div class="sheet">${labels.join("")}</div>
<script nonce="${nonce}">
  document.getElementById("print-now").addEventListener("click", function () { window.print(); });
  ${autoPrint ? 'window.addEventListener("load", function () { setTimeout(function () { window.print(); }, 300); });' : ""}
</script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
