import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { saveRecipe } from "@/server/services/recipe-service";

const schema = z.object({
  productId: z.string().min(1).max(64),
  productType: z.enum(["GOODS", "PROCESSED", "MANUFACTURED", "SERVICE"]),
  components: z.array(z.object({ componentId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(1_000_000) })).max(30),
});

/** Loại hàng và định lượng nguyên liệu (JSON only). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema,
    async (input, user) => {
      await prisma.$transaction((tx) => saveRecipe(tx, input.productId, input, user.id));
      return { ok: true };
    },
    { forbidden: "Bạn không có quyền sửa hàng hóa.", invalid: "Định lượng không hợp lệ (số lượng là số nguyên theo đơn vị cơ bản của nguyên liệu).", failed: "Không thể lưu định lượng.", feature: "productions" });
}
