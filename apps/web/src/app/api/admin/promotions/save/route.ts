import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { promotionSchema } from "@/lib/promotion-schema";
import { savePromotion } from "@/server/services/promotion-service";
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "promotions:write", promotionSchema, (input, user) => prisma.$transaction(tx => savePromotion(tx, input, user.id)), { forbidden: "Bạn không có quyền quản lý khuyến mại.", invalid: "Dữ liệu khuyến mại không hợp lệ.", duplicate: "Mã chương trình đã tồn tại.", failed: "Không thể lưu khuyến mại." });
}
