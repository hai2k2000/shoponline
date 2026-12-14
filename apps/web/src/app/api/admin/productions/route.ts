import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { cancelProduction, createProduction } from "@/server/services/recipe-service";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), productId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(100_000), note: z.string().trim().max(500).nullable().default(null) }),
  z.object({ action: z.literal("cancel"), id: z.string().min(1).max(64) }),
]);

/** Phiếu sản xuất: tạo (hoàn thành ngay) và hủy (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "inventory:write", schema,
    async (input, user) => {
      if (input.action === "cancel") return prisma.$transaction((tx) => cancelProduction(tx, input.id, user.id));
      const branch = await currentBranch(user);
      return prisma.$transaction((tx) => createProduction(tx, input, user.id, branch.current?.id ?? null));
    },
    { forbidden: "Bạn không có quyền sản xuất.", invalid: "Thông tin phiếu sản xuất không hợp lệ.", failed: "Không thể lưu phiếu sản xuất.", feature: "productions" });
}
