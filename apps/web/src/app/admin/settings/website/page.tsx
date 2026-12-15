import { hasPermission } from "@/lib/admin-api";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { WebsiteClient } from "./WebsiteClient";

export const dynamic = "force-dynamic";

export default async function WebsitePage() {
  const user = await requireAdminPageUser("settings:read", "/admin/settings/website");
  const [photos, roomTypes, setting] = await Promise.all([
    prisma.sitePhoto.findMany({ orderBy: [{ kind: "asc" }, { roomTypeId: "asc" }, { sortOrder: "asc" }], select: { id: true, kind: true, roomTypeId: true, alt: true, width: true, height: true } }),
    prisma.roomType.findMany({ where: { status: "ACTIVE" }, orderBy: { priceNight: "asc" }, select: { id: true, name: true } }),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { publicIntro: true, publicAround: true, publicRules: true } }),
  ]);
  return (
    <WebsiteClient
      canWrite={hasPermission(user, "settings:write")}
      photos={photos}
      roomTypes={roomTypes}
      content={{ intro: setting?.publicIntro || "", around: setting?.publicAround || "", rules: setting?.publicRules || "" }}
    />
  );
}
