import { cookies } from "next/headers";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";
import { PromotionsClient } from "./PromotionsClient";

export const dynamic = "force-dynamic";

export default async function PromotionsPage() {
  await requireAdminPageUser("promotions:read", "/admin/promotions");
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [rows, products, categories, brands, branches, customerGroups] = await Promise.all([prisma.promotion.findMany({ orderBy: { updatedAt: "desc" } }), prisma.product.findMany({ where: { status: { notIn: ["ARCHIVED", "DRAFT"] } }, select: { id: true, name: true } }), prisma.category.findMany({ select: { id: true, name: true } }), prisma.brand.findMany({ select: { id: true, name: true } }), prisma.branch.findMany({ select: { id: true, name: true } }), prisma.customerGroup.findMany({ select: { id: true, name: true } })]);
  return (
    <PromotionsClient
      sessionToken={sessionToken}
      options={{ products, categories, brands, branches, customerGroups }}
      rows={rows.map((row) => ({
        ...row,
        tiers: Array.isArray(row.tiers) ? row.tiers as { minQuantity: number; percent: number }[] : null,
        id: row.id,
        code: row.code,
        name: row.name,
        discountType: row.discountType,
        discountValue: Number(row.discountValue),
        minOrder: Number(row.minOrder),
        maxDiscount: row.maxDiscount == null ? null : Number(row.maxDiscount),
        usageLimit: row.usageLimit,
        usedCount: row.usedCount,
        status: row.status,
        startsAt: row.startsAt?.toISOString() || null,
        endsAt: row.endsAt?.toISOString() || null,
      }))}
    />
  );
}
