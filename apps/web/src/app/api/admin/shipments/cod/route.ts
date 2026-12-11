import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { codCreateSchema } from "@/lib/delivery-schema";
import { prisma } from "@/lib/prisma";
import { createCodReconciliation } from "@/server/services/cod-service";

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "shipments:write", codCreateSchema, (input, user) => prisma.$transaction(tx => createCodReconciliation(tx, input, user.id)), {
    forbidden: "Bạn không có quyền quản lý vận đơn.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể lưu giao hàng. Vui lòng thử lại.",
  });
}
