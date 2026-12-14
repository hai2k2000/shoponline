import { cookies } from "next/headers";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";
import { ReturnsClient } from "./ReturnsClient";

export const dynamic = "force-dynamic";

export default async function ReturnsPage() {
  await requireAdminPageUser("returns:read", "/admin/returns");
  await requireAdminPageFeature("store");
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [returns, orders] = await Promise.all([
    prisma.returnRequest.findMany({
      orderBy: { updatedAt: "desc" },
      include: { order: { select: { orderCode: true, customer: { select: { name: true } } } }, items: { select: { productName: true, sku: true, quantity: true, total: true } } },
    }),
    prisma.order.findMany({
      where: { orderStatus: { in: ["COMPLETED", "SHIPPING"] } },
      orderBy: { updatedAt: "desc" },
      include: { customer: { select: { name: true } }, payments: { select: { amount: true } } },
    }),
  ]);
  const exchangeIds = returns.map((row) => row.exchangeOrderId).filter((id): id is string => Boolean(id));
  const exchangeCodes = new Map((exchangeIds.length ? await prisma.order.findMany({ where: { id: { in: exchangeIds } }, select: { id: true, orderCode: true } }) : []).map((row) => [row.id, row.orderCode]));

  return (
    <ReturnsClient
      sessionToken={sessionToken}
      rows={returns.map((row) => ({
        id: row.id,
        code: row.code,
        orderCode: row.order.orderCode,
        customer: row.order.customer?.name || "Khách lẻ",
        status: row.status,
        reason: row.reason,
        refundAmount: Number(row.refundAmount),
        receivedAt: row.receivedAt?.toISOString() || null,
        refundedAt: row.refundedAt?.toISOString() || null,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
        kind: row.kind,
        fee: Number(row.fee),
        exchangeOrderCode: row.exchangeOrderId ? exchangeCodes.get(row.exchangeOrderId) || null : null,
        items: row.items.map((item) => ({ name: item.productName, sku: item.sku, quantity: item.quantity, total: Number(item.total) })),
      }))}
      orders={orders.map((row) => ({
        id: row.id,
        orderCode: row.orderCode,
        customer: row.customer?.name || "Khách lẻ",
        total: Number(row.total),
        paid: row.payments.reduce((sum, item) => sum + Number(item.amount), 0),
        orderStatus: row.orderStatus,
      }))}
    />
  );
}
