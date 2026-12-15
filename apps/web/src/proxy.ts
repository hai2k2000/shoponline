import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

const PUBLIC_PATHS = new Set(["/admin/login", "/admin/login/submit", "/admin/logout", "/api/health", "/favicon.ico"]);

function isPublicPath(pathname: string) {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/_next/")) return true;
  // Khách quét QR tại bàn để gọi món: không cần đăng nhập, quyền nằm ở mã bí mật trong đường dẫn.
  if (/^\/order\/[A-Za-z0-9_-]{16,64}$/.test(pathname)) return true;
  if (pathname.startsWith("/api/admin/")) return true;
  // Khách đặt phòng từ trang giới thiệu: route tự giới hạn số lần gửi.
  if (pathname.startsWith("/api/public/")) return true;
  if (pathname.startsWith("/api/")) return false;
  return /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|webmanifest)$/.test(pathname);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  // Nhân viên xem trước trang khách (nút "Xem trang khách" trong Thiết lập).
  if (pathname === "/" && request.nextUrl.searchParams.get("xem") === "khach") return NextResponse.rewrite(new URL("/gioi-thieu", request.url));

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    if (pathname === "/") return NextResponse.redirect(new URL("/admin/dashboard", request.url));
    return NextResponse.next();
  }

  // Trang chủ cho khách: route /gioi-thieu tự trả trang homestay hoặc chuyển về đăng nhập.
  if (pathname === "/") return NextResponse.rewrite(new URL("/gioi-thieu", request.url));

  const loginUrl = new URL("/admin/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
