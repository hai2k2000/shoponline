import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (user) {
    await prisma.activityLog.create({
      data: { userId: user.id, action: "LOGOUT", entityType: "User", entityId: user.id, description: "Đăng xuất khỏi hệ thống" },
    });
  }
  // Location tương đối: sau proxy request.url mang host nội bộ của container.
  // Clear-Site-Data xoá các trang bản mobile /m đã lưu để xem offline trên máy này.
  const response = new NextResponse(null, { status: 303, headers: { Location: "/admin/login", "Clear-Site-Data": '"cache", "storage"' } });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
