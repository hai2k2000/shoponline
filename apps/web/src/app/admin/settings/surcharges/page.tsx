import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { SurchargesClient } from "./SurchargesClient";

export const dynamic = "force-dynamic";

export default async function SurchargesPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/surcharges");
  const rows = await prisma.surcharge.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return (
    <SurchargesClient
      canWrite={hasPermission(user, "settings:write")}
      rows={rows.map((row) => ({ id: row.id, code: row.code, name: row.name, kind: row.kind, value: Number(row.value), autoApply: row.autoApply, status: row.status, sortOrder: row.sortOrder }))}
    />
  );
}
