import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { qrTable } from "@/server/services/table-service";
import { optionGroupsByProduct } from "@/server/services/dish-option-service";
import { QrOrderClient } from "./QrOrderClient";
import { hasFeature } from "@/lib/business-types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Gọi món tại bàn", robots: { index: false, follow: false } };

export default async function QrOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [table, setting] = await Promise.all([qrTable(prisma, token), prisma.storeSetting.findUnique({ where: { id: "default" }, select: { storeName: true, businessType: true } })]);
  const storeName = setting?.storeName || "ShopOnline";
  if (!hasFeature(setting?.businessType, "qrOrdering")) return <main className="mx-auto grid min-h-screen w-full max-w-md place-items-center p-6 text-center"><div><p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{storeName}</p><h1 className="mt-2 text-2xl font-bold">Tính năng không bật cho ngành này</h1></div></main>;
  if (!table) {
    return (
      <main className="mx-auto grid min-h-screen w-full max-w-md place-items-center p-6 text-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{storeName}</p>
          <h1 className="mt-2 text-2xl font-bold">Mã QR không còn hiệu lực</h1>
          <p className="mt-2 text-slate-600">Vui lòng gọi nhân viên để được phục vụ.</p>
        </div>
      </main>
    );
  }
  const [products, tab] = await Promise.all([
    prisma.product.findMany({
      where: { status: "ACTIVE", soldOutAt: null },
      orderBy: { name: "asc" },
      take: 500,
      select: { id: true, name: true, salePrice: true, promotionPrice: true, thumbnail: true, unit: true, shortDescription: true, categoryId: true, category: { select: { name: true } } },
    }),
    prisma.tableOrder.findFirst({
      where: { tableId: table.id, status: "OPEN" },
      select: { items: { where: { kitchenStatus: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" }, select: { id: true, productName: true, quantity: true, price: true, kitchenStatus: true, options: true, note: true } } },
    }),
  ]);
  const optionGroups = await optionGroupsByProduct(prisma, products);
  return (
    <QrOrderClient
      token={token}
      storeName={storeName}
      tableName={table.name}
      areaName={table.area?.name || null}
      products={products.map((product) => ({
        id: product.id,
        name: product.name,
        price: Number(product.promotionPrice || product.salePrice),
        listPrice: Number(product.salePrice),
        unit: product.unit,
        thumbnail: product.thumbnail,
        description: product.shortDescription,
        categoryName: product.category?.name || "Khác",
        optionGroups: optionGroups.get(product.id) || [],
      }))}
      ordered={(tab?.items || []).map((item) => ({ id: item.id, name: item.productName, quantity: item.quantity, price: Number(item.price), status: item.kitchenStatus, note: [item.options, item.note].filter(Boolean).join(" · ") || null }))}
    />
  );
}
