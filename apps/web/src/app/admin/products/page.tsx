import { cookies } from "next/headers";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";
import { ProductsClient } from "./ProductsClient";
import { orderedQuantities } from "@/server/services/customer-order-service";
import { hasFeature } from "@/lib/business-types";

export const dynamic = "force-dynamic";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ search?: string; categoryId?: string; brandId?: string }> }) {
  await requireAdminPageUser("products:read", "/admin/products");
  const cookieStore = await cookies();
  const params = await searchParams;
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [rows, categories, brands, attributes, ordered, setting] = await Promise.all([
    prisma.product.findMany({
      orderBy: [{ updatedAt: "desc" }],
      include: {
        category: { select: { name: true } },
        brand: { select: { name: true } },
        inventory: true,
        images: { orderBy: { sortOrder: "asc" } },
        units: { orderBy: { conversion: "asc" } },
        parent: { select: { id: true, name: true } },
        _count: { select: { variants: true } },
        components: { select: { componentId: true, quantity: true } },
      },
    }),
    prisma.category.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    prisma.brand.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.productAttribute.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true, values: true } }),
    orderedQuantities(prisma),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { businessType: true } }),
  ]);

  return (
    <ProductsClient
      sessionToken={sessionToken}
      initialQuery={params.search || ""}
      initialCategoryId={params.categoryId || ""}
      initialBrandId={params.brandId || ""}
      categories={categories}
      brands={brands}
      attributes={attributes}
      variantsEnabled={hasFeature(setting?.businessType, "variants")}
      barcodeLabelsEnabled={hasFeature(setting?.businessType, "barcodeLabels")}
      productionsEnabled={hasFeature(setting?.businessType, "productions")}
      batchesEnabled={hasFeature(setting?.businessType, "batches")}
      weighingEnabled={hasFeature(setting?.businessType, "weighing")}
      rows={rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        sku: row.sku,
        shortDescription: row.shortDescription,
        description: row.description,
        thumbnail: row.thumbnail,
        costPrice: Number(row.costPrice),
        salePrice: Number(row.salePrice),
        promotionPrice: row.promotionPrice === null ? null : Number(row.promotionPrice),
        minStock: row.minStock,
        maxStock: row.maxStock,
        brandId: row.brandId,
        brandName: row.brand?.name || null,
        location: row.location,
        barcode: row.barcode,
        ordered: ordered.get(row.id) || 0,
        weightGram: row.weightGram,
        trackExpiry: row.trackExpiry,
        soldByWeight: row.soldByWeight,
        scaleCode: row.scaleCode,
        status: row.status,
        updatedAt: row.updatedAt.toISOString(),
        categoryId: row.categoryId,
        categoryName: row.category?.name || null,
        quantity: row.inventory?.quantity || 0,
        reservedQuantity: row.inventory?.reservedQuantity || 0,
        images: row.images.map((img) => ({ id: img.id, imageUrl: img.imageUrl, sortOrder: img.sortOrder })),
        metaTitle: row.metaTitle,
        metaDescription: row.metaDescription,
        tags: row.tags,
        unit: row.unit,
        units: row.units.map((unit) => ({ id: unit.id, name: unit.name, conversion: unit.conversion, salePrice: Number(unit.salePrice), sku: unit.sku })),
        parentId: row.parentId,
        parentName: row.parent?.name || null,
        attributes: row.attributes && typeof row.attributes === "object" && !Array.isArray(row.attributes) ? Object.fromEntries(Object.entries(row.attributes).map(([key, value]) => [key, String(value)])) : null,
        variantCount: row._count.variants,
        productType: row.productType,
        components: row.components.map((component) => ({ componentId: component.componentId, quantity: component.quantity })),
      }))}
    />
  );
}
