"use server";

import { z } from "zod";
import { AdminFormError } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { submitQrOrder } from "@/server/services/table-service";
import { hasFeature } from "@/lib/business-types";

const schema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  items: z.array(z.object({ productId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(20), note: z.string().trim().max(120).nullable().default(null), optionIds: z.array(z.string().min(1).max(64)).max(10).default([]) })).min(1).max(20),
});

/** Khách gửi món từ QR tại bàn. Không cần đăng nhập: mã bí mật của bàn là quyền. */
export async function submitQrOrderAction(input: unknown): Promise<{ ok: true; tableName: string } | { ok: false; error: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Món đã chọn không hợp lệ. Vui lòng tải lại trang." };
  try {
    const setting = await prisma.storeSetting.findUnique({ where: { id: "default" }, select: { businessType: true } });
    if (!hasFeature(setting?.businessType, "qrOrdering")) return { ok: false, error: "Tính năng không bật cho ngành này" };
    const result = await prisma.$transaction((tx) => submitQrOrder(tx, parsed.data.token, parsed.data.items), { timeout: 15_000 });
    return { ok: true, tableName: result.tableName };
  } catch (error) {
    if (error instanceof AdminFormError) return { ok: false, error: error.message };
    console.error("QR order failed", error);
    return { ok: false, error: "Không gửi được món. Vui lòng thử lại hoặc gọi nhân viên." };
  }
}
