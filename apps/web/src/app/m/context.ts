import type { AdminPagePermission } from "@/lib/admin-permissions";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";

/** Đăng nhập, tính năng phòng, chi nhánh và tòa đang chọn (?b=) dùng chung cho các màn /m. */
export async function mobileContext(path: string, b: string | undefined, permission: AdminPagePermission = "orders:read") {
  const user = await requireAdminPageUser(permission, path);
  await requireAdminPageFeature("rooms");
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  const buildings = await prisma.roomBuilding.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });
  const building = buildings.some((item) => item.id === b) ? b! : "";
  return { user, branchId: current?.id ?? null, branchWhere, buildings, building, roomWhere: { status: "ACTIVE" as const, ...branchWhere, ...(building ? { buildingId: building } : {}) } };
}
