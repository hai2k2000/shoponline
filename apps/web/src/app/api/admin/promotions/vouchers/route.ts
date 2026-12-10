import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/admin-api";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { issueVouchersSchema } from "@/lib/promotion-schema";
import { issueVouchers } from "@/server/services/promotion-service";
import { csvExportResponse } from "@/lib/csv-export";
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "promotions:write", issueVouchersSchema, (input, user) => prisma.$transaction(tx => issueVouchers(tx, input, user.id)), { forbidden: "Bạn không có quyền phát hành voucher.", invalid: "Số lượng từ 1 đến 1000, tiền tố chỉ gồm chữ và số.", failed: "Không thể phát hành voucher." });
}
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "promotions:write")) return NextResponse.json({ error: "Không có quyền xem voucher." }, { status: 403 });
  const promotionId = request.nextUrl.searchParams.get("promotionId") || "";
  const page = Math.max(1, Math.min(100000, Number(request.nextUrl.searchParams.get("page")) || 1));
  const csv = request.nextUrl.searchParams.get("format") === "csv";
  const where = { promotionId };
  const rows = await prisma.promotionVoucher.findMany({ where, orderBy: { createdAt: "desc" }, ...(csv ? {} : { skip: (page - 1) * 50, take: 50 }), include: { order: { select: { orderCode: true } } } });
  if (csv) {
    await prisma.activityLog.create({ data: { userId: user.id, action: "EXPORT", entityType: "Promotion", entityId: promotionId, description: `Xuất ${rows.length} mã voucher` } });
    return csvExportResponse("vouchers", [["Mã", "Trạng thái", "Ngày dùng", "Hóa đơn"], ...rows.map(row => [row.code, row.usedAt ? "Đã dùng" : "Chưa dùng", row.usedAt?.toISOString() || "", row.order?.orderCode || ""])]);
  }
  return NextResponse.json({ rows, total: await prisma.promotionVoucher.count({ where }), page });
}
