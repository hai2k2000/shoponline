import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { CatalogMetaClient } from "./CatalogMetaClient";

export const dynamic = "force-dynamic";

/** Thương hiệu và thuộc tính chuẩn (Màu, Size, Chất liệu) cho hàng thời trang. */
export default async function CatalogMetaPage() {
  const user = await requireAdminPageUser("products:read", "/admin/products/attributes");
  await requireAdminPageFeature("variants");
  const [brands, attributes, brandCounts] = await Promise.all([
    prisma.brand.findMany({ orderBy: [{ status: "asc" }, { name: "asc" }] }),
    prisma.productAttribute.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.product.groupBy({ by: ["brandId"], where: { brandId: { not: null }, status: { not: "ARCHIVED" } }, _count: { _all: true } }),
  ]);
  const countByBrand = new Map(brandCounts.map((row) => [row.brandId, row._count._all]));
  return (
    <CatalogMetaClient
      canWrite={hasPermission(user, "products:write")}
      brands={brands.map((brand) => ({ id: brand.id, name: brand.name, active: brand.status !== "ARCHIVED", products: countByBrand.get(brand.id) || 0 }))}
      attributes={attributes.map((item) => ({ id: item.id, name: item.name, values: item.values, sortOrder: item.sortOrder }))}
    />
  );
}
