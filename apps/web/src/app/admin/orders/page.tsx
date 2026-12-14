import { cookies } from "next/headers";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { SESSION_COOKIE } from "@/lib/session";
import { OrdersClient } from "./OrdersClient";

export const dynamic = "force-dynamic";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const user = await requireAdminPageUser("orders:read", "/admin/orders");
  const { branches } = await currentBranch(user);
  const cookieStore = await cookies();
  const params = await searchParams;
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [orders, customers, products, setting] = await Promise.all([
    prisma.order.findMany({
      orderBy: [{ updatedAt: "desc" }],
      include: {
        channelOrders: { select: { channelOrderCode: true } },
        customer: { select: { name: true } },
        branch: { select: { name: true } },
        items: { select: { productId: true, productName: true, sku: true, quantity: true, salePrice: true, total: true } },
        payments: { select: { amount: true } },
        shipments: { select: { status: true, trackingCode: true, carrier: true, shippedAt: true, deliveredAt: true, createdAt: true }, orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.customer.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true },
    }),
    prisma.product.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      include: { inventory: true },
    }),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { bankBin: true, bankAccountNumber: true, bankAccountName: true } }),
  ]);

  return (
    <OrdersClient
      sessionToken={sessionToken}
      bank={setting}
      initialQuery={params.search || ""}
      branches={branches.length > 1 ? branches.map((item) => ({ id: item.id, name: item.name })) : []}
      rows={orders.map((row) => ({
        id: row.id,
        orderCode: row.orderCode,
        channel: row.channel,
        channelOrderCode: row.channelOrders.map(item => item.channelOrderCode).join(", "),
        branchId: row.branchId,
        branchName: row.branch?.name ?? null,
        customerName: row.customer?.name || "Khách lẻ",
        total: Number(row.total),
        paid: row.payments.reduce((sum, payment) => sum + Number(payment.amount), 0),
        paymentStatus: row.paymentStatus,
        orderStatus: row.orderStatus,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
        shipments: row.shipments.map((shipment) => ({
          status: shipment.status,
          trackingCode: shipment.trackingCode,
          carrier: shipment.carrier,
          shippedAt: shipment.shippedAt?.toISOString() || null,
          deliveredAt: shipment.deliveredAt?.toISOString() || null,
          createdAt: shipment.createdAt.toISOString(),
        })),
        items: row.items.map((item) => ({
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          quantity: item.quantity,
          salePrice: Number(item.salePrice),
          total: Number(item.total),
        })),
      }))}
      customers={customers}
      products={products.map((row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        salePrice: Number(row.salePrice),
        available: (row.inventory?.quantity || 0) - (row.inventory?.reservedQuantity || 0),
      })).filter((row) => row.available > 0)}
    />
  );
}
