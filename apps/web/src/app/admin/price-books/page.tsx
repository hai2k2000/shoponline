import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { isoFromVnDate } from "@/lib/store-settings";
import { PriceBooksClient } from "./PriceBooksClient";

export const dynamic = "force-dynamic";

function isExpired(endsAt: Date | null) {
  return Boolean(endsAt && endsAt.getTime() < Date.now());
}

export default async function PriceBooksPage() {
  const user = await requireAdminPageUser("products:read", "/admin/price-books");
  await requireAdminPageFeature("store");
  const [books, products, groups] = await Promise.all([
    prisma.priceBook.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      include: { customerGroup: { select: { name: true } }, items: { select: { productId: true, price: true } } },
    }),
    prisma.product.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, salePrice: true, costPrice: true, categoryId: true, category: { select: { name: true } } },
    }),
    prisma.customerGroup.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <PriceBooksClient
      canWrite={hasPermission(user, "products:write")}
      groups={groups}
      products={products.map((product) => ({ id: product.id, name: product.name, sku: product.sku, salePrice: Number(product.salePrice), costPrice: Number(product.costPrice), categoryName: product.category?.name || null }))}
      rows={books.map((book) => ({
        id: book.id,
        name: book.name,
        customerGroupId: book.customerGroupId,
        customerGroupName: book.customerGroup?.name || null,
        startDate: book.startsAt ? isoFromVnDate(book.startsAt) : "",
        endDate: book.endsAt ? isoFromVnDate(book.endsAt) : "",
        status: book.status,
        note: book.note,
        expired: isExpired(book.endsAt),
        items: book.items.map((item) => ({ productId: item.productId, price: Number(item.price) })),
      }))}
    />
  );
}
