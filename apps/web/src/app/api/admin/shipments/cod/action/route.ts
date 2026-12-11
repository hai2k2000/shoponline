import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { codActionSchema } from "@/lib/delivery-schema";
import { prisma } from "@/lib/prisma";
import { actCodReconciliation } from "@/server/services/cod-service";

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "shipments:write", codActionSchema, (input, user) => prisma.$transaction(tx => actCodReconciliation(tx, input.id, input.action, user.id)), {
    forbidden: "Bạn không có quyền quản lý vận đơn.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể lưu giao hàng. Vui lòng thử lại.",
  });
}
