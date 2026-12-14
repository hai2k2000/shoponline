import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { handleAdminJson } from "@/lib/admin-json";
import { getCurrentUser } from "@/lib/auth";
import { adminFeatureResponse } from "@/lib/admin-feature";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { addDeposit, cancelCustomerOrder, createCustomerOrder, mergeCustomerOrders, topUpReservations } from "@/server/services/customer-order-service";

const id = z.string().min(1).max(64);
const money = z.number().finite().min(0).max(1_000_000_000_000);
const fund = z.enum(["CASH", "BANK"]);

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    items: z.array(z.object({ productId: id, unitId: id.nullable().default(null), quantity: z.number().int().min(1).max(100_000) })).min(1).max(200),
    customerId: id,
    priceBookId: id.nullable().default(null),
    discount: money.default(0),
    deposit: money.default(0),
    depositFund: fund.default("CASH"),
    expectedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    note: z.string().trim().max(500).nullable().default(null),
  }),
  z.object({ action: z.literal("deposit"), id, amount: money, fund }),
  z.object({ action: z.literal("cancel"), id, reason: z.string().trim().max(200).nullable().default(null), deposit: z.enum(["REFUND", "FORFEIT"]).nullable().default(null) }),
  z.object({ action: z.literal("merge"), ids: z.array(id).min(2).max(20) }),
  z.object({ action: z.literal("topUp"), id }),
]);

/** Đơn đặt hàng: GET danh sách đơn đang giữ hàng (cho quầy), ?id= chi tiết để lập hóa đơn. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "orders:write")) return NextResponse.json({ error: "Bạn không có quyền xem đơn đặt hàng." }, { status: 403 });
  const featureResponse = await adminFeatureResponse("customerOrders");
  if (featureResponse) return featureResponse;
  const params = request.nextUrl.searchParams;
  const one = (params.get("id") || "").slice(0, 64);
  const q = (params.get("q") || "").trim().slice(0, 60);
  const orders = await prisma.customerOrder.findMany({
    where: {
      status: "OPEN",
      ...(one ? { id: one } : {}),
      ...(q ? { OR: [{ code: { contains: q, mode: "insensitive" } }, { customer: { name: { contains: q, mode: "insensitive" } } }, { customer: { phone: { contains: q } } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: one ? 1 : 30,
    include: { customer: { select: { id: true, name: true, phone: true } }, items: { orderBy: { productName: "asc" } } },
  });
  return NextResponse.json({
    orders: orders.map((order) => ({
      id: order.id,
      code: order.code,
      createdAt: order.createdAt.toISOString(),
      expectedAt: order.expectedAt?.toISOString() ?? null,
      customerId: order.customer.id,
      customerName: order.customer.name,
      customerPhone: order.customer.phone,
      priceBookId: order.priceBookId,
      discount: Number(order.discount),
      total: Number(order.total),
      deposit: order.depositStatus === "HELD" ? Number(order.depositAmount) : 0,
      note: order.note,
      items: order.items.map((item) => ({ productId: item.productId, unitId: item.unitId, name: item.productName, sku: item.sku, unitName: item.unitName, quantity: item.quantity, conversion: item.conversion, price: Number(item.price), reserved: item.reserved })),
    })),
  });
}

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema, async (input, user) => {
    if (input.action === "create") {
      const branchId = (await currentBranch(user)).current?.id ?? null;
      const expectedAt = input.expectedAt ? new Date(`${input.expectedAt}T00:00:00+07:00`) : null;
      return prisma.$transaction((tx) => createCustomerOrder(tx, { ...input, expectedAt, branchId }, user.id));
    }
    if (input.action === "deposit") return prisma.$transaction((tx) => addDeposit(tx, input.id, input.amount, input.fund, user.id));
    if (input.action === "cancel") return prisma.$transaction((tx) => cancelCustomerOrder(tx, input.id, input.reason, input.deposit, user.id));
    if (input.action === "merge") return prisma.$transaction((tx) => mergeCustomerOrders(tx, input.ids, user.id));
    return prisma.$transaction((tx) => topUpReservations(tx, input.id, user.id));
  }, { forbidden: "Bạn không có quyền xử lý đơn đặt hàng.", invalid: "Dữ liệu đơn đặt hàng không hợp lệ.", failed: "Không thể xử lý đơn đặt hàng.", feature: "customerOrders" });
}
