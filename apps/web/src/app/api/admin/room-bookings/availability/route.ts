import { NextResponse, type NextRequest } from "next/server";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { adminFeatureResponse } from "@/lib/admin-feature";
import { getCurrentUser } from "@/lib/auth";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { roomAvailability } from "@/server/services/room-booking-service";

/** Phòng trống theo hạng phòng: ?from=ISO&to=ISO[&except=bookingId]. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !canReadAdminPage(user.role, "orders:read")) return NextResponse.json({ error: "Bạn không có quyền xem phòng trống." }, { status: 403 });
  const featureResponse = await adminFeatureResponse("rooms");
  if (featureResponse) return featureResponse;
  const params = request.nextUrl.searchParams;
  const from = new Date(params.get("from") || "");
  const to = new Date(params.get("to") || "");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to.getTime() - from.getTime() > 90 * 24 * 3_600_000) return NextResponse.json({ error: "Khung giờ không hợp lệ." }, { status: 400 });
  const except = (params.get("except") || "").slice(0, 64) || null;
  const branchId = (await currentBranch(user)).current?.id ?? null;
  return NextResponse.json({ types: await roomAvailability(prisma, from, to, branchId, except) });
}
