import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { reportBroken } from "@/server/services/room-asset-service";

const schema = z.object({ id: z.string().min(1).max(64), note: z.string().trim().max(300).nullable().default(null).transform((value) => value || null) });

/** Homestay: lễ tân (quyền đặt phòng) báo tài sản hỏng. Thêm, sửa, sửa chữa tài sản vẫn cần quyền thiết lập. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, ["orders:write", "settings:write"], schema,
    (input, user) => prisma.$transaction((tx) => reportBroken(tx, input.id, input.note, user.id)),
    { forbidden: "Bạn không có quyền báo hỏng tài sản.", invalid: "Dữ liệu báo hỏng không hợp lệ.", failed: "Không thể báo hỏng tài sản.", feature: "rooms" });
}
