import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { DishOptionsClient } from "./DishOptionsClient";

export const dynamic = "force-dynamic";

export default async function DishOptionsPage() {
  const user = await requireAdminPageUser("products:read", "/admin/dish-options");
  await requireAdminPageFeature("dishOptions");
  const [groups, categories, products] = await Promise.all([
    prisma.dishOptionGroup.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { options: { orderBy: { sortOrder: "asc" } }, categories: { select: { id: true, name: true } }, products: { select: { id: true, name: true } } },
    }),
    prisma.category.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { status: { in: ["ACTIVE", "HIDDEN"] }, productType: { in: ["GOODS", "PROCESSED", "MANUFACTURED"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true } }),
  ]);
  return (
    <DishOptionsClient
      canWrite={hasPermission(user, "products:write")}
      categories={categories}
      products={products}
      rows={groups.map((group) => ({
        id: group.id,
        name: group.name,
        multiple: group.multiple,
        allProducts: group.allProducts,
        status: group.status,
        options: group.options.map((option) => ({ name: option.name, price: Number(option.price) })),
        categories: group.categories,
        products: group.products,
      }))}
    />
  );
}
