import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { einvoiceProvider } from "@/server/integrations/einvoice";
import { getIntegration } from "@/server/services/integration-service";
import { EInvoicesClient } from "./EInvoicesClient";

export const dynamic = "force-dynamic";

function recentStart() {
  return new Date(Date.now() - 90 * 24 * 3_600_000);
}

export default async function EInvoicesPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const user = await requireAdminPageUser("finance:read", "/admin/e-invoices");
  const params = await searchParams;
  const [state, invoices, orders] = await Promise.all([
    getIntegration(prisma, "EINVOICE"),
    prisma.eInvoice.findMany({ orderBy: { createdAt: "desc" }, take: 500 }),
    prisma.order.findMany({
      where: { orderStatus: "COMPLETED", createdAt: { gte: recentStart() } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, orderCode: true, total: true, createdAt: true, customer: { select: { name: true, phone: true, email: true, address: true } } },
    }),
  ]);
  const orderIds = [...new Set(invoices.map((invoice) => invoice.orderId))];
  const invoiceOrders = new Map((await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, orderCode: true } })).map((order) => [order.id, order.orderCode]));
  const blocked = new Set(invoices.filter((invoice) => invoice.status !== "CANCELLED").map((invoice) => invoice.orderId));
  const provider = einvoiceProvider(state.provider);
  return (
    <EInvoicesClient
      canWrite={hasPermission(user, "finance:write")}
      initialOrderCode={params.order || null}
      setup={{ enabled: state.enabled, providerName: provider?.name || null, sandbox: state.sandbox }}
      rows={invoices.map((invoice) => ({
        id: invoice.id,
        orderId: invoice.orderId,
        orderCode: invoiceOrders.get(invoice.orderId) || "",
        status: invoice.status,
        provider: einvoiceProvider(invoice.provider)?.name || invoice.provider,
        sandbox: invoice.sandbox,
        buyerName: invoice.buyerName,
        buyerTaxCode: invoice.buyerTaxCode,
        buyerAddress: invoice.buyerAddress,
        buyerEmail: invoice.buyerEmail,
        buyerPhone: invoice.buyerPhone,
        templateCode: invoice.templateCode,
        series: invoice.series,
        invoiceNo: invoice.invoiceNo,
        lookupCode: invoice.lookupCode,
        vatRate: invoice.vatRate,
        amount: Number(invoice.amount),
        vatAmount: Number(invoice.vatAmount),
        totalAmount: Number(invoice.totalAmount),
        error: invoice.error,
        issuedAt: invoice.issuedAt?.toISOString() || null,
        createdAt: invoice.createdAt.toISOString(),
        cancelReason: invoice.cancelReason,
      }))}
      orders={orders.filter((order) => !blocked.has(order.id)).map((order) => ({
        id: order.id,
        orderCode: order.orderCode,
        total: Number(order.total),
        createdAt: order.createdAt.toISOString(),
        customerName: order.customer?.name || null,
        customerPhone: order.customer?.phone || null,
        customerEmail: order.customer?.email || null,
        customerAddress: order.customer?.address || null,
      }))}
    />
  );
}
