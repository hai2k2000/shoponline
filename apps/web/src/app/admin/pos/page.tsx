import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { isoFromVnDate, vnTodayIso } from "@/lib/store-settings";
import { priceBookActiveWhere } from "@/server/services/catalog-advanced-service";
import { branchQuantityOf, defaultBranchId } from "@/server/services/inventory-service";
import { activeSurcharges } from "@/server/services/surcharge-service";
import { optionGroupsByProduct } from "@/server/services/dish-option-service";
import { processedAvailable, UNTRACKED_STOCK } from "@/server/services/recipe-service";
import { currentShift } from "@/server/services/staff-service";
import { PosClient } from "./PosClient";
import { hasFeature } from "@/lib/business-types";

export const dynamic = "force-dynamic";

export default async function PosPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const orderParam = (await searchParams).order;
  const initialOrderId = (Array.isArray(orderParam) ? orderParam[0] : orderParam)?.slice(0, 64) || null;
  const user = await requireAdminPageUser("orders:read", "/admin/pos");
  await requireAdminPageFeature("store");
  const today = vnTodayIso().slice(5);
  // Stock shown to the cashier is the stock of the branch the sale will be taken from (open shift first, then the chosen branch).
  const [shift, { current }] = await Promise.all([currentShift(prisma, user.id), currentBranch(user)]);
  const defaultId = await defaultBranchId(prisma);
  const saleBranchId = shift?.branchId ?? current?.id ?? defaultId;
  const [products, customers, setting, priceBooks] = await Promise.all([
    prisma.product.findMany({
      // Hàng dịch vụ ghi tiền phòng (ROOM-…) chỉ dùng khi trả phòng ở Lễ tân.
      where: { status: { in: ["ACTIVE", "HIDDEN"] }, NOT: { sku: { startsWith: "ROOM-" } } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, barcode: true, soldByWeight: true, scaleCode: true, salePrice: true, promotionPrice: true, thumbnail: true, unit: true, units: { orderBy: { conversion: "asc" }, select: { id: true, name: true, conversion: true, salePrice: true, sku: true } }, category: { select: { id: true, name: true } }, inventory: { select: { quantity: true, reservedQuantity: true } }, branchStocks: { select: { branchId: true, quantity: true } }, productType: true, soldOutAt: true, categoryId: true, components: { select: { componentId: true, quantity: true } } },
    }),
    prisma.customer.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, points: true, birthday: true, groupId: true, customerGroup: { select: { name: true, discountPercent: true, status: true } } },
    }),
    prisma.storeSetting.findUnique({ where: { id: "default" } }),
    prisma.priceBook.findMany({ where: priceBookActiveWhere(new Date()), orderBy: { name: "asc" }, include: { items: { select: { productId: true, price: true } } } }),
  ]);

  // Món chế biến: bán được bao nhiêu tính từ tồn nguyên liệu tại chi nhánh bán.
  const componentIds = [...new Set(products.flatMap((product) => product.components.map((row) => row.componentId)))];
  const componentStocks = componentIds.length
    ? await prisma.product.findMany({ where: { id: { in: componentIds } }, select: { id: true, inventory: { select: { quantity: true, reservedQuantity: true } }, branchStocks: { select: { branchId: true, quantity: true } } } })
    : [];
  const stockOf = (row: { inventory: { quantity: number; reservedQuantity: number } | null; branchStocks: Array<{ branchId: string; quantity: number }> }) =>
    Math.max(0, Math.min((row.inventory?.quantity || 0) - (row.inventory?.reservedQuantity || 0), branchQuantityOf(row.branchStocks, saleBranchId, defaultId, row.inventory?.quantity || 0)));
  const optionGroups = await optionGroupsByProduct(prisma, products);
  const componentAvailable = new Map(componentStocks.map((row) => [row.id, stockOf(row)]));
  const availableOf = (product: (typeof products)[number]) => {
    if (product.productType === "SERVICE") return UNTRACKED_STOCK;
    if (product.productType === "PROCESSED") return processedAvailable(product.components.map((row) => ({ quantity: row.quantity, available: componentAvailable.get(row.componentId) || 0 })));
    return stockOf(product);
  };

  return (
    <PosClient
      deliveryPartners={await prisma.deliveryPartner.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } })}
      customerOrdersEnabled={hasFeature(setting?.businessType, "customerOrders")}
      quickSaleEnabled={hasFeature(setting?.businessType, "quickSale")}
      dishOptionsEnabled={hasFeature(setting?.businessType, "dishOptions")}
      surcharges={await activeSurcharges(prisma)}
      cashier={user.name || user.email}
      initialOrderId={initialOrderId}
      canOverrideReturns={user.role === "ADMIN" || user.role === "MANAGER"}
      store={{ name: setting?.storeName || "ShopOnline", address: setting?.address || null, phone: setting?.phone || null }}
      bank={setting ? { bankBin: setting.bankBin, bankAccountNumber: setting.bankAccountNumber, bankAccountName: setting.bankAccountName } : null}
      priceBooks={priceBooks.map((book) => ({ id: book.id, name: book.name, customerGroupId: book.customerGroupId, prices: Object.fromEntries(book.items.map((item) => [item.productId, Number(item.price)])) }))}
      loyalty={{ enabled: Boolean(setting?.loyaltyEnabled), pointValue: Math.max(1, setting?.loyaltyPointValue || 100) }}
      customers={customers.map((customer) => {
        const group = customer.customerGroup?.status === "ACTIVE" ? customer.customerGroup : null;
        return {
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          points: customer.points,
          birthdayToday: Boolean(customer.birthday && isoFromVnDate(customer.birthday).slice(5) === today),
          groupId: group ? customer.groupId : null,
          groupName: group?.name || null,
          groupDiscount: group ? Number(group.discountPercent) : 0,
        };
      })}
      products={products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        price: Number(product.promotionPrice || product.salePrice),
        listPrice: Number(product.salePrice),
        thumbnail: product.thumbnail,
        categoryId: product.category?.id || null,
        categoryName: product.category?.name || null,
        unit: product.unit,
        units: product.units.map((unit) => ({ id: unit.id, name: unit.name, conversion: unit.conversion, price: Number(unit.salePrice), sku: unit.sku })),
        available: availableOf(product),
        optionGroups: optionGroups.get(product.id) || [],
        soldOut: Boolean(product.soldOutAt),
        soldByWeight: product.soldByWeight,
        scaleCode: product.scaleCode,
      }))}
    />
  );
}
