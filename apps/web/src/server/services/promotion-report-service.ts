import type { Prisma } from "@/generated/prisma/client";
export async function promotionReport(db: { orderPromotion: Prisma.TransactionClient["orderPromotion"] }, bounds: { gte?: Date; lt?: Date; lte?: Date } | undefined, branchId: string | null) {
  const records = await db.orderPromotion.findMany({ where: { order: { orderStatus: "COMPLETED", ...(bounds ? { createdAt: bounds } : {}), ...(branchId ? { branchId } : {}) } }, include: { order: { select: { id: true, total: true } }, promotion: { select: { name: true } } } });
  const grouped = new Map<string, { id: string; name: string; orders: Set<string>; revenue: number; discount: number }>();
  for (const record of records) {
    const row = grouped.get(record.promotionId) ?? { id: record.promotionId, name: record.promotion.name, orders: new Set<string>(), revenue: 0, discount: 0 };
    if (!row.orders.has(record.orderId)) { row.revenue += Number(record.order.total); row.orders.add(record.orderId); }
    row.discount += Number(record.amount);
    grouped.set(row.id, row);
  }
  return [...grouped.values()].map(row => ({ ...row, orders: row.orders.size })).sort((a, b) => b.revenue - a.revenue);
}
