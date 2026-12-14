import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { PartnersClient } from "./PartnersClient";
export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await requireAdminPageUser("shipments:read", "/admin/shipments/partners");
  await requireAdminPageFeature("store");
  const rows = await prisma.deliveryPartner.findMany({ orderBy: { name: "asc" } });
  return <PartnersClient canWrite={hasPermission(user, "shipments:write")} rows={rows.map(({ id, name, type, phone, status, note, config }) => ({ id, name, type, phone, status, note, configured: !!config }))} />;
}
