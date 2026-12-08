import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { PrintTemplatesClient } from "./PrintTemplatesClient";

export const dynamic = "force-dynamic";

export default async function PrintTemplatesPage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/print-templates");
  const templates = await prisma.printTemplate.findMany({ orderBy: [{ type: "asc" }, { isDefault: "desc" }, { name: "asc" }] });
  return (
    <PrintTemplatesClient
      canWrite={hasPermission(user, "settings:write")}
      templates={templates.map((row) => ({ id: row.id, type: row.type, name: row.name, paperSize: row.paperSize, content: row.content, isDefault: row.isDefault, updatedAt: row.updatedAt.toISOString() }))}
    />
  );
}
