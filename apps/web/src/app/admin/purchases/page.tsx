import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { PurchasesClient } from "./PurchasesClient";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Ngày theo giờ Việt Nam dạng YYYY-MM-DD. */
function vnDay(date: Date) {
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ productId?: string; quantity?: string; note?: string; search?: string }> }) {
  await requireAdminPageUser("purchases:read", "/admin/purchases");
  const cookieStore = await cookies();
  const params = await searchParams;
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [purchases, suppliers, products] = await Promise.all([
    prisma.purchaseOrder.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        supplier: { select: { id: true, name: true } },
        items: { select: { productId: true, productName: true, sku: true, quantity: true, costPrice: true, total: true, batchCode: true, expiryDate: true } },
      },
    }),
    prisma.supplier.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { status: { not: "ARCHIVED" }, productType: { in: ["GOODS", "MANUFACTURED"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true, costPrice: true, trackExpiry: true, soldByWeight: true, inventory: { select: { quantity: true } } } }),
  ]);
  const debtIds = purchases.map((row) => row.debtId).filter((id): id is string => Boolean(id));
  const debts = debtIds.length ? await prisma.debt.findMany({ where: { id: { in: debtIds } }, select: { id: true, amount: true, paidAmount: true } }) : [];
  const debtById = new Map(debts.map((debt) => [debt.id, Number(debt.amount) - Number(debt.paidAmount)]));

  return (
    <PurchasesClient
      rows={purchases.map((row) => ({
        id: row.id,
        code: row.code,
        supplierId: row.supplier?.id || null,
        supplier: row.supplier?.name || "Chưa chọn",
        status: row.status,
        subtotal: Number(row.subtotal),
        discount: Number(row.discount),
        shippingFee: Number(row.shippingFee),
        total: Number(row.total),
        paidAmount: Number(row.paidAmount),
        debtRemaining: row.debtId ? debtById.get(row.debtId) ?? 0 : 0,
        expectedAt: row.expectedAt?.toISOString() || null,
        receivedAt: row.receivedAt?.toISOString() || null,
        note: row.note,
        items: row.items.map((item) => ({ productId: item.productId, productName: item.productName, sku: item.sku, quantity: item.quantity, costPrice: Number(item.costPrice), total: Number(item.total), batchCode: item.batchCode, expiryDate: item.expiryDate ? vnDay(item.expiryDate) : null })),
      }))}
      suppliers={suppliers}
      products={products.map((row) => ({ id: row.id, name: row.name, sku: row.sku, costPrice: Number(row.costPrice), stock: row.inventory?.quantity || 0, trackExpiry: row.trackExpiry, soldByWeight: row.soldByWeight }))}
      sessionToken={sessionToken}
      initialProductId={params.productId || ""}
      initialQuery={params.search || ""}
      initialQuantity={Math.max(1, Number(params.quantity || 1) || 1)}
      initialNote={params.note || ""}
      initialOpen={Boolean(params.productId)}
    />
  );
}
