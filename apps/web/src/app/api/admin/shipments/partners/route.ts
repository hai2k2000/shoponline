import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { deliveryPartnerSchema } from "@/lib/delivery-schema";
import { prisma } from "@/lib/prisma";
import { saveDeliveryPartner } from "@/server/services/delivery-partner-service";

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "shipments:write", deliveryPartnerSchema, (input, user) => prisma.$transaction(tx => saveDeliveryPartner(tx, input, user.id)), {
    forbidden: "Bạn không có quyền quản lý vận đơn.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể lưu giao hàng. Vui lòng thử lại.",
  });
}
