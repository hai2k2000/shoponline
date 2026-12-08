import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { setKitchenStatus } from "@/server/services/table-service";

const schema = z.object({ itemIds: z.array(z.string().min(1).max(64)).min(1).max(300), status: z.enum(["COOKING", "READY", "SERVED"]) });

/** Màn hình bếp, bar: cập nhật trạng thái chế biến của món (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "orders:write", schema,
    (input, user) => prisma.$transaction((tx) => setKitchenStatus(tx, input.itemIds, input.status, user.id)),
    { forbidden: "Bạn không có quyền cập nhật bếp.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể cập nhật món." });
}
