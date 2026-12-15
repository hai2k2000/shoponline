import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/** Ảnh trang công khai (?s=thumb: ảnh nhỏ). Ảnh không đổi theo id nên cache lâu. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const small = request.nextUrl.searchParams.get("s") === "thumb";
  const photo = await prisma.sitePhoto.findUnique({ where: { id }, select: { data: !small, thumb: small } });
  const bytes = small ? photo?.thumb : photo?.data;
  if (!bytes) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
}
