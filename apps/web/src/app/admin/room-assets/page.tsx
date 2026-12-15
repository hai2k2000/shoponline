import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageFeature, requireAdminPageUser } from "@/lib/admin-page";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { AssetsClient } from "./AssetsClient";

export const dynamic = "force-dynamic";

const vnDate = (value: Date | null) => (value ? new Date(value.getTime() + 7 * 3_600_000).toISOString().slice(0, 10) : null);

/** Homestay: tài sản trong phòng và khu chung của từng tòa, kèm lịch sử sửa chữa. */
export default async function RoomAssetsPage({ searchParams }: { searchParams: Promise<{ room?: string }> }) {
  const user = await requireAdminPageUser("orders:read", "/admin/room-assets");
  await requireAdminPageFeature("rooms");
  const { current } = await currentBranch(user);
  const branchWhere = current ? { OR: [{ branchId: current.id }, { branchId: null }] } : {};
  const [buildings, rooms, assets] = await Promise.all([
    prisma.roomBuilding.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.room.findMany({ where: { status: "ACTIVE", ...branchWhere }, orderBy: [{ building: { sortOrder: "asc" } }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, buildingId: true } }),
    prisma.roomAsset.findMany({
      where: { status: "ACTIVE", ...branchWhere },
      orderBy: { code: "asc" },
      take: 5000,
      include: { repairs: { orderBy: { createdAt: "desc" }, take: 20 } },
    }),
  ]);
  return (
    <AssetsClient
      canWrite={hasPermission(user, "settings:write")}
      canReport={hasPermission(user, "orders:write") || hasPermission(user, "settings:write")}
      buildings={buildings}
      rooms={rooms}
      initialRoomId={(await searchParams).room || ""}
      assets={assets.map((asset) => ({
        id: asset.id, code: asset.code, name: asset.name, group: asset.group, roomId: asset.roomId, buildingId: asset.buildingId,
        quantity: asset.quantity, value: Number(asset.value), purchaseDate: vnDate(asset.purchaseDate), condition: asset.condition, note: asset.note,
        repairs: asset.repairs.map((repair) => ({ id: repair.id, description: repair.description, vendor: repair.vendor, cost: Number(repair.cost), fixed: repair.fixed, createdAt: repair.createdAt.toISOString() })),
      }))}
    />
  );
}
