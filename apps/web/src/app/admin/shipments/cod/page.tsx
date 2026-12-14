import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { CodClient } from "./CodClient";
export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await requireAdminPageUser("shipments:read", "/admin/shipments/cod");
  await requireAdminPageFeature("store");
  const [rows, pending, partners] = await Promise.all([
    prisma.codReconciliation.findMany({ orderBy: { createdAt: "desc" }, include: { partner: { select: { name: true } }, shipments: { include: { order: { select: { orderCode: true } } } } } }),
    prisma.shipment.findMany({ where: { status: "DELIVERED", codStatus: "PENDING", reconciliationId: null, partnerId: { not: null } }, include: { order: { select: { orderCode: true } } } }),
    prisma.deliveryPartner.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const shipment = (s: typeof pending[number]) => ({ id: s.id, partnerId: s.partnerId!, orderCode: s.order.orderCode, trackingCode: s.trackingCode, codAmount: Number(s.codAmount), shippingFee: Number(s.shippingFee) });
  return <CodClient canWrite={hasPermission(user, "shipments:write")} partners={partners} pending={pending.map(shipment)} rows={rows.map(r => ({ id: r.id, code: r.code, partner: r.partner.name, status: r.status, totalCod: Number(r.totalCod), totalFee: Number(r.totalFee), amount: Number(r.amount), fund: r.fund, note: r.note, createdAt: r.createdAt.toISOString(), shipments: r.shipments.map(shipment) }))} />;
}
