import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { handleAdminJson } from "@/lib/admin-json";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { closeShift, currentShift, openShift, shiftSummary } from "@/server/services/staff-service";

const money = z.number().finite().min(0).max(1_000_000_000_000);

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), openingCash: money, note: z.string().trim().max(300).nullable().default(null) }),
  z.object({ action: z.literal("close"), id: z.string().min(1).max(64), countedCash: money, note: z.string().trim().max(300).nullable().default(null) }),
]);

/** Ca thu ngân của người đang đăng nhập (POS dùng để hiện trạng thái ca và số liệu tạm tính). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "orders:write")) return NextResponse.json({ error: "Bạn không có quyền." }, { status: 403 });
  const shift = await currentShift(prisma, user.id);
  if (!shift) return NextResponse.json({ shift: null });
  const { summary, expectedCash } = await shiftSummary(prisma, shift, new Date());
  return NextResponse.json({ shift: { id: shift.id, openedAt: shift.openedAt.toISOString(), openingCash: Number(shift.openingCash), expectedCash, summary } });
}

/** Mở ca / kết ca (JSON only). Kết ca của người khác cần quyền tài chính. */
export async function POST(request: NextRequest) {
  const viewer = await getCurrentUser();
  const branchId = viewer ? (await currentBranch(viewer)).current?.id ?? null : null;
  return handleAdminJson(request, ["orders:write", "finance:write"], schema, (input, user) => prisma.$transaction(async (tx) => {
    if (input.action === "open") {
      if (!hasPermission(user, "orders:write")) throw new AdminFormError("VALIDATION_ERROR", "Chỉ nhân viên bán hàng mới mở ca thu ngân.");
      const shift = await openShift(tx, user.id, input.openingCash, input.note || null, branchId);
      return { id: shift.id };
    }
    return closeShift(tx, input.id, input.countedCash, input.note || null, { id: user.id, canCloseOthers: hasPermission(user, "finance:write") });
  }), { forbidden: "Bạn không có quyền thao tác ca.", invalid: "Dữ liệu ca không hợp lệ.", failed: "Không thể cập nhật ca." });
}
