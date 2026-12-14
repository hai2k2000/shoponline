import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { CustomerOrdersClient } from "./CustomerOrdersClient";

export const dynamic = "force-dynamic";

export default async function CustomerOrdersPage() {
  await requireAdminPageUser("orders:read", "/admin/customer-orders");
  await requireAdminPageFeature("customerOrders");
  const rows = await prisma.customerOrder.findMany({
    orderBy: { createdAt: "desc" },
    take: 1000,
    include: { customer: { select: { name: true, phone: true } }, items: { orderBy: { productName: "asc" } } },
  });
  const invoiceIds = rows.map((row) => row.invoiceId).filter((id): id is string => Boolean(id));
  const [invoices, users] = await Promise.all([
    invoiceIds.length ? prisma.order.findMany({ where: { id: { in: invoiceIds } }, select: { id: true, orderCode: true } }) : [],
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);
  const invoiceCode = new Map(invoices.map((row) => [row.id, row.orderCode]));
  const codeById = new Map(rows.map((row) => [row.id, row.code]));
  const userName = new Map(users.map((row) => [row.id, row.name]));
  // Quá hẹn: đã qua hết ngày hẹn lấy hàng (giờ Việt Nam) mà đơn vẫn đang giữ hàng.
  const now = new Date();

  return (
    <CustomerOrdersClient
      rows={rows.map((row) => ({
        id: row.id,
        code: row.code,
        status: row.status,
        customerId: row.customerId,
        customerName: row.customer.name,
        customerPhone: row.customer.phone,
        total: Number(row.total),
        discount: Number(row.discount),
        deposit: Number(row.depositAmount),
        depositFund: row.depositFund,
        depositStatus: row.depositStatus,
        expectedAt: row.expectedAt?.toISOString() ?? null,
        overdue: row.status === "OPEN" && !!row.expectedAt && row.expectedAt.getTime() + 86_400_000 <= now.getTime(),
        note: row.note,
        cancelReason: row.cancelReason,
        invoiceCode: row.invoiceId ? invoiceCode.get(row.invoiceId) ?? null : null,
        mergedInto: row.mergedIntoId ? codeById.get(row.mergedIntoId) ?? null : null,
        createdBy: row.createdById ? userName.get(row.createdById) ?? null : null,
        createdAt: row.createdAt.toISOString(),
        items: row.items.map((item) => ({ name: item.productName, sku: item.sku, unitName: item.unitName, quantity: item.quantity, base: item.quantity * item.conversion, price: Number(item.price), total: Number(item.total), reserved: item.reserved })),
      }))}
    />
  );
}
