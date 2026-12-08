import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { vnDateFromIso } from "@/lib/store-settings";
import { archivePriceBook, MAX_PRICE_BOOK_ITEMS, savePriceBook } from "@/server/services/catalog-advanced-service";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null);

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: z.string().min(1).max(64).nullable().default(null),
    name: z.string().trim().min(1).max(80),
    customerGroupId: z.string().min(1).max(64).nullable().default(null),
    startDate: day,
    endDate: day,
    status: z.enum(["ACTIVE", "HIDDEN"]).default("ACTIVE"),
    note: z.string().trim().max(300).nullable().default(null),
    items: z.array(z.object({ productId: z.string().min(1).max(64), price: z.number().min(0).max(1e12) })).max(MAX_PRICE_BOOK_ITEMS),
  }),
  z.object({ action: z.literal("archive"), id: z.string().min(1).max(64) }),
]);

/** Bảng giá (JSON only). Dates are VN calendar days: start at 00:00, end at 23:59:59 VN time. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema,
    (input, user) => prisma.$transaction((tx) => {
      if (input.action === "archive") return archivePriceBook(tx, input.id, user.id);
      const startsAt = input.startDate ? vnDateFromIso(input.startDate) : null;
      const endsAt = input.endDate ? new Date(vnDateFromIso(input.endDate).getTime() + 86_400_000 - 1) : null;
      return savePriceBook(tx, { id: input.id, name: input.name, customerGroupId: input.customerGroupId, startsAt, endsAt, status: input.status, note: input.note || null, items: input.items }, user.id);
    }),
    { forbidden: "Bạn không có quyền sửa bảng giá.", invalid: "Dữ liệu bảng giá không hợp lệ.", duplicate: "Tên bảng giá đã tồn tại.", failed: "Không thể lưu bảng giá." });
}
