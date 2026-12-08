import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { MAX_UNITS, saveProductUnits } from "@/server/services/catalog-advanced-service";

const schema = z.object({
  productId: z.string().min(1).max(64),
  unit: z.string().trim().min(1).max(30),
  units: z.array(z.object({
    name: z.string().trim().min(1).max(30),
    conversion: z.number().int().min(2).max(100000),
    salePrice: z.number().min(0).max(1e12),
    sku: z.string().trim().max(60).nullable().default(null),
  })).max(MAX_UNITS),
});

/** Đơn vị tính của một hàng hóa: đơn vị cơ bản + danh sách đơn vị quy đổi (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema,
    (input, user) => prisma.$transaction((tx) => saveProductUnits(tx, input.productId, input.unit, input.units.map((u) => ({ ...u, sku: u.sku || null })), user.id)),
    { forbidden: "Bạn không có quyền sửa hàng hóa.", invalid: "Dữ liệu đơn vị tính không hợp lệ.", duplicate: "Mã đơn vị đã được dùng.", failed: "Không thể lưu đơn vị tính." });
}
