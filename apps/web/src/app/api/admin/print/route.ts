import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { AdminFormError } from "@/lib/admin-form";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { escapeHtml, paperSize, PRINT_TYPES, renderTemplate, type PrintType } from "@/lib/print-templates";
import { loadPrintData, printPermission, resolveTemplate } from "@/server/services/print-service";
import { adminFeatureResponse } from "@/lib/admin-feature";

/**
 * Printable page for one document, rendered with the store's print template (Thiết lập > Mẫu in).
 * Served as a standalone HTML page with a CSP: template HTML cannot run scripts, only our nonce'd print() call.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.status !== "ACTIVE") return new NextResponse("Phiên đăng nhập đã hết hạn.", { status: 401 });

  const params = request.nextUrl.searchParams;
  const type = params.get("type") as PrintType;
  if (type === "TAB_BILL") {
    const response = await adminFeatureResponse("tables");
    if (response) return response;
  }
  const id = (params.get("id") || "").slice(0, 64);
  if (!PRINT_TYPES.some((item) => item.value === type) || !id) return new NextResponse("Yêu cầu không hợp lệ.", { status: 400 });

  if (type !== "STOCK_DOC" && !canReadAdminPage(user.role, printPermission(type))) return new NextResponse("Bạn không có quyền in chứng từ này.", { status: 403 });

  let loaded;
  try {
    loaded = await loadPrintData(prisma, type, id, user.name);
  } catch (error) {
    if (error instanceof AdminFormError) return new NextResponse(error.message, { status: 404 });
    throw error;
  }
  if (!canReadAdminPage(user.role, printPermission(type, loaded.stockDocType))) return new NextResponse("Bạn không có quyền in chứng từ này.", { status: 403 });

  const [template, options] = await Promise.all([
    resolveTemplate(prisma, type, params.get("template")),
    prisma.printTemplate.findMany({ where: { type }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const paper = paperSize(template.paperSize);
  const promotions = type === "ORDER" ? await prisma.orderPromotion.findMany({ where: { orderId: id }, orderBy: { createdAt: "asc" } }) : [];
  const promotionDetails = promotions.length ? `<section><h3>Khuyến mại</h3>${promotions.map(p => `<p>${escapeHtml(p.name)}${p.kind === "BUY_X_GET_Y" ? " (giá trị quà tặng)" : " (đã áp dụng)"}: ${new Intl.NumberFormat("vi-VN").format(Number(p.amount))} đ</p>`).join("")}</section>` : "";
  const body = renderTemplate(template.content, loaded.data) + promotionDetails;
  const nonce = randomBytes(16).toString("base64");
  const autoPrint = params.get("auto") !== "0";
  const base = `/api/admin/print?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;

  const toolbar = `<div class="no-print toolbar">
  <strong>${escapeHtml(loaded.title)}</strong>
  <span>Mẫu: ${escapeHtml(template.name)} · ${escapeHtml(paper.value)}</span>
  ${options.length > 1 ? options.map((option) => `<a href="${base}&template=${encodeURIComponent(option.id)}&auto=0">${escapeHtml(option.name)}</a>`).join(" ") : ""}
  <button id="print-now" type="button">In</button>
</div>`;

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(loaded.title)}</title>
<style>
  @page { size: ${paper.page}; margin: ${paper.value.startsWith("K") ? "2mm" : "12mm"}; }
  html, body { margin: 0; background: #fff; }
  .sheet { width: ${paper.width}; margin: 0 auto; padding: 8px 0; }
  .toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; padding: 10px 16px; border-bottom: 1px solid #ddd; font: 14px Arial, sans-serif; background: #f8fafc; }
  .toolbar a { color: #0f766e; }
  .toolbar button { margin-left: auto; padding: 6px 16px; border: 0; border-radius: 6px; background: #0f766e; color: #fff; font-weight: bold; cursor: pointer; }
  @media screen { .sheet { max-width: ${paper.value.startsWith("K") ? paper.width : "190mm"}; } }
  @media print { .no-print { display: none !important; } .sheet { padding: 0; } }
</style>
</head>
<body>
${toolbar}
<div class="sheet">${body}</div>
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
      "Content-Security-Policy": `default-src 'none'; img-src https: data: 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
