import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { isoFromVnDate, vnTodayIso } from "@/lib/store-settings";
import { PosClient } from "./PosClient";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const user = await requireAdminPageUser("orders:read", "/admin/pos");
  const today = vnTodayIso().slice(5);
  const [products, customers, setting] = await Promise.all([
    prisma.product.findMany({
      where: { status: { in: ["ACTIVE", "HIDDEN"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, salePrice: true, promotionPrice: true, thumbnail: true, category: { select: { id: true, name: true } }, inventory: { select: { quantity: true, reservedQuantity: true } } },
    }),
    prisma.customer.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, points: true, birthday: true, customerGroup: { select: { name: true, discountPercent: true, status: true } } },
    }),
    prisma.storeSetting.findUnique({ where: { id: "default" } }),
  ]);

  return (
    <PosClient
      cashier={user.name || user.email}
      store={{ name: setting?.storeName || "ShopOnline", address: setting?.address || null, phone: setting?.phone || null }}
      bank={setting ? { bankBin: setting.bankBin, bankAccountNumber: setting.bankAccountNumber, bankAccountName: setting.bankAccountName } : null}
      loyalty={{ enabled: Boolean(setting?.loyaltyEnabled), pointValue: Math.max(1, setting?.loyaltyPointValue || 100) }}
      customers={customers.map((customer) => {
        const group = customer.customerGroup?.status === "ACTIVE" ? customer.customerGroup : null;
        return {
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          points: customer.points,
          birthdayToday: Boolean(customer.birthday && isoFromVnDate(customer.birthday).slice(5) === today),
          groupName: group?.name || null,
          groupDiscount: group ? Number(group.discountPercent) : 0,
        };
      })}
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
