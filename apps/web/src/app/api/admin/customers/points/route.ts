import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { canReadAdminPage } from "@/lib/admin-permissions";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { adjustCustomerPoints } from "@/server/services/loyalty-service";

/** Point history of one customer (newest first). */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !canReadAdminPage(user.role, "customers:read")) return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  const id = (request.nextUrl.searchParams.get("id") || "").slice(0, 64);
  const rows = await prisma.pointTransaction.findMany({ where: { customerId: id }, orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json({ history: rows.map((row) => ({ id: row.id, type: row.type, points: row.points, balanceAfter: row.balanceAfter, note: row.note, createdAt: row.createdAt.toISOString() })) });
}

const adjustSchema = z.object({ id: z.string().min(1).max(64), delta: z.number().int().min(-10_000_000).max(10_000_000), note: z.string().trim().max(200).default("") });

/** Manual point adjustment (cộng/trừ điểm). */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "customers:write")) return NextResponse.json({ error: "Bạn không có quyền điều chỉnh điểm." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });
  const parsed = adjustSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  try {
    const points = await prisma.$transaction((tx) => adjustCustomerPoints(tx, parsed.data.id, parsed.data.delta, parsed.data.note, user.id));
    return NextResponse.json({ points });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    throw error;
  }
}
