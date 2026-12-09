import type { StockDocType } from "@/generated/prisma/client";
import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { STOCK_DOC_META } from "@/server/services/stock-doc-service";
import { StockDocsClient, type StockDocRow } from "./StockDocsClient";

/** Server part shared by /admin/stocktakes, /admin/write-offs and /admin/supplier-returns. */
export async function StockDocsPage({ type, search }: { type: Exclude<StockDocType, "PRODUCTION">; search?: string }) {
  const meta = STOCK_DOC_META[type];
  const user = await requireAdminPageUser(type === "SUPPLIER_RETURN" ? "purchases:read" : "inventory:read", meta.path);
  const isReturn = type === "SUPPLIER_RETURN";

  const [docs, products, suppliers, purchases, users] = await Promise.all([
    prisma.stockDocument.findMany({
      where: { type },
      orderBy: { createdAt: "desc" },
      take: 500,
      include: {
        supplier: { select: { name: true } },
        purchaseOrder: { select: { code: true } },
        items: { orderBy: { productName: "asc" } },
      },
    }),
    prisma.product.findMany({
      where: { status: { not: "ARCHIVED" }, productType: { in: ["GOODS", "MANUFACTURED"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, costPrice: true, category: { select: { name: true } }, inventory: { select: { quantity: true, reservedQuantity: true } } },
    }),
    isReturn ? prisma.supplier.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    isReturn
      ? prisma.purchaseOrder.findMany({
          where: { status: "RECEIVED" },
          orderBy: { receivedAt: "desc" },
          take: 200,
          select: { id: true, code: true, supplierId: true, items: { select: { productId: true, quantity: true, costPrice: true } } },
        })
      : Promise.resolve([]),
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);
  const userNames = new Map(users.map((row) => [row.id, row.name]));

  const rows: StockDocRow[] = docs.map((doc) => ({
    id: doc.id,
    code: doc.code,
    status: doc.status,
    supplierId: doc.supplierId,
    supplier: doc.supplier?.name || null,
    purchaseOrderId: doc.purchaseOrderId,
    purchaseCode: doc.purchaseOrder?.code || null,
    reason: doc.reason,
    note: doc.note,
    totalQuantity: doc.totalQuantity,
    totalValue: Number(doc.totalValue),
    refundAmount: Number(doc.refundAmount),
    createdBy: (doc.createdById && userNames.get(doc.createdById)) || "-",
    createdAt: doc.createdAt.toISOString(),
    completedAt: doc.completedAt?.toISOString() || null,
    items: doc.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      systemQuantity: item.systemQuantity,
      actualQuantity: item.actualQuantity,
      quantity: item.quantity,
      unitCost: Number(item.unitCost),
      total: Number(item.total),
    })),
  }));

  return (
    <StockDocsClient
      type={type}
      rows={rows}
      canWrite={hasPermission(user, isReturn ? "purchases:write" : "inventory:write")}
      initialQuery={search || ""}
      products={products.map((row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        category: row.category?.name || "",
        costPrice: Number(row.costPrice),
        stock: row.inventory?.quantity || 0,
        reserved: row.inventory?.reservedQuantity || 0,
      }))}
      suppliers={suppliers}
      purchases={purchases.map((row) => ({ id: row.id, code: row.code, supplierId: row.supplierId, items: row.items.map((item) => ({ productId: item.productId, quantity: item.quantity, costPrice: Number(item.costPrice) })) }))}
    />
  );
}
