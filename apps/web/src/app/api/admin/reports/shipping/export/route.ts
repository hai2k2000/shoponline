import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { AdminFormError } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { shippingReport } from "@/server/services/shipping-report-service";
export async function GET(request: NextRequest) {
  const user = await getCurrentUser(); if (!user || !canReadAdminPage(user.role, "reports:read")) return NextResponse.json({ error: "Không có quyền xem báo cáo." }, { status: 403 });
  try {
    const data = await shippingReport(prisma, request.nextUrl.searchParams.get("from") || undefined, request.nextUrl.searchParams.get("to") || undefined);
    const rows: (string | number)[][] = [["Đối tác", "Vận đơn chờ", "COD chờ đối soát", "Đang giao", "COD đang giao"], ...data.pending.map(r => [r.partner, r.count, r.pendingCod, r.shippingCount, r.shippingCod]), [], ["Tháng", "Đối tác", "Người trả phí", "Vận đơn", "Phí ship"], ...data.fees.map(r => [r.month, r.partner, r.payer === "SHOP" ? "Shop" : "Khách hàng", r.count, r.fee])];
    const cell = (v: string | number) => { const s = String(v); return `"${(/^[=+@\-\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`; };
    return new NextResponse("\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="shipping.csv"' } });
  } catch (e) { if (e instanceof AdminFormError) return NextResponse.json({ error: e.message }, { status: 400 }); throw e; }
}
