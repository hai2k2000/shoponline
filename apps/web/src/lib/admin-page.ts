import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canReadAdminPage, type AdminPagePermission } from "@/lib/admin-permissions";

export async function requireAdminPageUser(permission: AdminPagePermission, nextPath: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/admin/login?next=${encodeURIComponent(nextPath)}`);
  if (!canReadAdminPage(user.role, permission)) redirect("/admin/dashboard");
  return user;
}
