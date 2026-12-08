import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BRANCH_COOKIE, userBranches } from "@/server/services/branch-service";

const schema = z.object({ branchId: z.string().min(1).max(64) });

/** Đổi chi nhánh làm việc của người đang đăng nhập (lưu vào cookie). JSON only. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Phiên đăng nhập đã hết hạn." }, { status: 401 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Chi nhánh không hợp lệ." }, { status: 400 });
  const branches = await userBranches(prisma, user);
  const branch = branches.find((item) => item.id === parsed.data.branchId);
  if (!branch) return NextResponse.json({ error: "Bạn không làm việc ở chi nhánh này." }, { status: 403 });
  const response = NextResponse.json({ branch: { id: branch.id, name: branch.name } });
  response.cookies.set(BRANCH_COOKIE, branch.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return response;
}
