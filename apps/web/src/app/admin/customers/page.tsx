import { cookies } from "next/headers";
import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";
import { isoFromVnDate, vnTodayIso } from "@/lib/store-settings";
import { CustomersClient } from "./CustomersClient";

export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const user = await requireAdminPageUser("customers:read", "/admin/customers");
  const cookieStore = await cookies();
  const params = await searchParams;
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [rows, groups, setting] = await Promise.all([
    prisma.customer.findMany({ orderBy: [{ updatedAt: "desc" }] }),
    prisma.customerGroup.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" } }),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { loyaltyEnabled: true } }),
  ]);
  return (
    <CustomersClient
      sessionToken={sessionToken}
      initialQuery={params.search || ""}
      canWrite={hasPermission(user, "customers:write")}
      loyaltyEnabled={Boolean(setting?.loyaltyEnabled)}
      todayMonthDay={vnTodayIso().slice(5)}
      groups={groups.map((row) => ({ id: row.id, name: row.name, discountPercent: Number(row.discountPercent) }))}
      rows={rows.map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        address: row.address,
        source: row.source,
        group: row.group,
        groupId: row.groupId,
        birthday: row.birthday ? isoFromVnDate(row.birthday) : null,
        gender: row.gender,
        points: row.points,
        notes: row.notes,
        status: row.status,
        totalOrders: row.totalOrders,
        totalSpent: Number(row.totalSpent),
        updatedAt: row.updatedAt.toISOString(),
      }))}
    />
  );
}
