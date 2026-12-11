import type { NextRequest } from "next/server";
import { handleAdminJson } from "@/lib/admin-json";
import { deliveryPushSchema } from "@/lib/delivery-schema";
import { pushShipment } from "@/server/services/delivery-service";

export async function POST(request: NextRequest) {
  return handleAdminJson(request, "shipments:write", deliveryPushSchema, (input, user) => pushShipment(input.id, input.mock, user.id), {
    forbidden: "Bạn không có quyền quản lý vận đơn.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể lưu giao hàng. Vui lòng thử lại.",
  });
}
