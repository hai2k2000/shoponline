import type { PrismaClient } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

export async function shippingReport(db: PrismaClient, from?: string, to?: string) {
  const date = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(`${value}T00:00:00+07:00`).getTime())) throw new AdminFormError("VALIDATION_ERROR", "Ngày không hợp lệ."); return new Date(`${value}T00:00:00+07:00`); };
  const gte = from ? date(from) : undefined; const lt = to ? new Date(date(to).getTime() + 86400_000) : undefined;
  if (gte && lt && gte >= lt) throw new AdminFormError("VALIDATION_ERROR", "Khoảng ngày không hợp lệ.");
  const rows = await db.shipment.findMany({ where: { createdAt: { gte, lt } }, include: { partner: { select: { name: true } } } });
  const pending = new Map<string, { partner: string; count: number; pendingCod: number; shippingCount: number; shippingCod: number }>();
  const fees = new Map<string, { month: string; partner: string; payer: string; count: number; fee: number }>();
  for (const s of rows) {
    const partner = s.partner?.name || s.carrier;
    const key = s.partnerId || `other:${s.carrier}`;
    const item = pending.get(key) || { partner, count: 0, pendingCod: 0, shippingCount: 0, shippingCod: 0 };
    if (s.codStatus === "PENDING" && s.status === "DELIVERED") { item.count++; item.pendingCod += Number(s.codAmount); }
    if (["PENDING", "PACKED", "SHIPPED"].includes(s.status) && Number(s.codAmount) > 0) { item.shippingCount++; item.shippingCod += Number(s.codAmount); }
    pending.set(key, item);
    const month = new Date(s.createdAt.getTime() + 7 * 3600_000).toISOString().slice(0, 7);
    const feeKey = `${month}:${key}:${s.feePayer}`;
    const fee = fees.get(feeKey) || { month, partner, payer: s.feePayer, count: 0, fee: 0 }; fee.count++; fee.fee += Number(s.shippingFee); fees.set(feeKey, fee);
  }
  return { pending: [...pending.values()].sort((a,b) => a.partner.localeCompare(b.partner)), fees: [...fees.values()].sort((a,b) => b.month.localeCompare(a.month) || a.partner.localeCompare(b.partner)) };
}
