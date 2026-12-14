import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { createVariants } from "@/server/services/catalog-advanced-service";

const schema = z.object({
  productId: z.string().min(1).max(64),
  attributes: z.array(z.object({ name: z.string().trim().min(1).max(30), values: z.array(z.string().trim().max(40)).min(1).max(20) })).min(1).max(3),
});

/** Tạo biến thể từ thuộc tính (Màu, Size...). Mỗi biến thể là một hàng hóa riêng. JSON only. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema,
    (input, user) => prisma.$transaction((tx) => createVariants(tx, input.productId, input.attributes, user.id)),
    { forbidden: "Bạn không có quyền sửa hàng hóa.", invalid: "Thuộc tính không hợp lệ.", duplicate: "Mã hàng biến thể bị trùng.", failed: "Không thể tạo biến thể.", feature: "variants" });
}
