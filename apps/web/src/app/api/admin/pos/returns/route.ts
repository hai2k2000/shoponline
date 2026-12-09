import { NextResponse, type NextRequest } from "next/server";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { handleAdminJson } from "@/lib/admin-json";
import { getCurrentUser } from "@/lib/auth";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { counterReturnSchema } from "@/lib/counter-return-schema";
import { quoteCounterReturn, recordCounterReturn, returnableOrder, settleCounterRefund } from "@/server/services/return-service";


/**
 * Trả hàng tại quầy.
 * GET ?q= tìm hóa đơn đã hoàn thành (mã, tên/SĐT khách); GET ?orderId= các dòng còn trả được.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "orders:write")) return NextResponse.json({ error: "Bạn không có quyền trả hàng." }, { status: 403 });
  const params = request.nextUrl.searchParams;
  const orderId = (params.get("orderId") || "").slice(0, 64);
  if (orderId) {
    try {
      return NextResponse.json({ order: await prisma.$transaction((tx) => returnableOrder(tx, orderId)) });
    } catch (error) {
      if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
      throw error;
    }
  }
  const q = (params.get("q") || "").trim().slice(0, 60);
  const branch = await currentBranch(user);
  const orders = await prisma.order.findMany({
    where: {
      orderStatus: "COMPLETED",
      ...(branch.current ? { OR: [{ branchId: branch.current.id }, { branchId: null }] } : {}),
      ...(q ? { AND: [{ OR: [{ orderCode: { contains: q, mode: "insensitive" } }, { customer: { name: { contains: q, mode: "insensitive" } } }, { customer: { phone: { contains: q } } }] }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, orderCode: true, createdAt: true, total: true, channel: true, customer: { select: { name: true, phone: true } }, _count: { select: { items: true } } },
  });
  return NextResponse.json({
    orders: orders.map((order) => ({ id: order.id, orderCode: order.orderCode, createdAt: order.createdAt.toISOString(), total: Number(order.total), channel: order.channel, customerName: order.customer?.name ?? null, customerPhone: order.customer?.phone ?? null, lines: order._count.items })),
  });
}

/** Trả hàng (không đổi): nhập kho, phiếu trả, trả tiền khách. Đổi hàng đi qua POST /api/admin/pos kèm exchange. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", counterReturnSchema, async (input, user) => {
    const branchId = (await currentBranch(user)).current?.id ?? null;
    const canOverride = user.role === "ADMIN" || user.role === "MANAGER";
    return prisma.$transaction(async (tx): Promise<unknown> => {
      const quote = await quoteCounterReturn(tx, { ...input, branchId }, canOverride);
      const ret = await recordCounterReturn(tx, quote, { ...input, branchId }, user.id);
      const paid = await settleCounterRefund(tx, ret, input.refundMethod, user.id);
      return { result: { ...ret, ...paid, lines: quote.lines.map((line) => ({ name: line.productName, sku: line.sku, quantity: line.quantity, total: line.total })) } };
    });
  }, { forbidden: "Bạn không có quyền trả hàng.", invalid: "Dữ liệu trả hàng không hợp lệ.", failed: "Không thể trả hàng, vui lòng thử lại." });
}
