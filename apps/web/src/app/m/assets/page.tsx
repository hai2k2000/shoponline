import { hasPermission } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { BuildingPicker } from "../BuildingPicker";
import { mobileContext } from "../context";
import { AssetReporter } from "./AssetReporter";

export const dynamic = "force-dynamic";

/** Báo hỏng tài sản: chọn phòng hoặc khu chung, chọn tài sản, ghi tình trạng. */
export default async function MobileAssetsPage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  const { b } = await searchParams;
  const { user, branchWhere, buildings, building, roomWhere } = await mobileContext("/m/assets", b);
  const [rooms, assets] = await Promise.all([
    prisma.room.findMany({ where: roomWhere, orderBy: [{ building: { sortOrder: "asc" } }, { area: "asc" }, { sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, buildingId: true } }),
    prisma.roomAsset.findMany({ where: { status: "ACTIVE", ...branchWhere, ...(building ? { buildingId: building } : {}) }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, group: true, roomId: true, buildingId: true, quantity: true, condition: true } }),
  ]);
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold">Báo hỏng tài sản</h1>
      <BuildingPicker buildings={buildings} value={building} />
      <AssetReporter canReport={hasPermission(user, "orders:write") || hasPermission(user, "settings:write")} buildings={buildings.filter((item) => !building || item.id === building)} rooms={rooms} assets={assets} />
    </div>
  );
}
