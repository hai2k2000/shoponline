import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canReadAdminPage, type AdminPagePermission } from "@/lib/admin-permissions";
import type { FeatureKey } from "@/lib/business-types";
import { hasFeature } from "@/lib/business-types";
import { getBusinessType } from "@/lib/admin-feature";

export async function requireAdminPageUser(permission: AdminPagePermission, nextPath: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/admin/login?next=${encodeURIComponent(nextPath)}`);
  if (!canReadAdminPage(user.role, permission)) redirect("/admin/dashboard");
  return user;
}

export async function requireAdminPageFeature(feature: FeatureKey) {
  if (!hasFeature(await getBusinessType(), feature)) redirect("/admin/dashboard");
}
