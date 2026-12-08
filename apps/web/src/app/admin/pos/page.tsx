import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { PosClient } from "./PosClient";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/pos");
  const [products, customers, setting] = await Promise.all([
    prisma.product.findMany({
      where: { status: { in: ["ACTIVE", "HIDDEN"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, salePrice: true, promotionPrice: true, thumbnail: true, category: { select: { id: true, name: true } }, inventory: { select: { quantity: true, reservedQuantity: true } } },
    }),
    prisma.customer.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, phone: true } }),
    prisma.storeSetting.findUnique({ where: { id: "default" } }),
  ]);

  return (
    <PosClient
      cashier={user.name || user.email}
      store={{ name: setting?.storeName || "ShopOnline", address: setting?.address || null, phone: setting?.phone || null }}
      bank={setting ? { bankBin: setting.bankBin, bankAccountNumber: setting.bankAccountNumber, bankAccountName: setting.bankAccountName } : null}
      customers={customers}
      products={products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        price: Number(product.promotionPrice || product.salePrice),
        listPrice: Number(product.salePrice),
        thumbnail: product.thumbnail,
        categoryId: product.category?.id || null,
        categoryName: product.category?.name || null,
        available: Math.max(0, (product.inventory?.quantity || 0) - (product.inventory?.reservedQuantity || 0)),
      }))}
    />
  );
}
