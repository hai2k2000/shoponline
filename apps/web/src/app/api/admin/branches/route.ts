import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { prisma } from "@/lib/prisma";
import { archiveBranch, saveBranch, setDefaultBranch } from "@/server/services/branch-service";

const text = (max: number) => z.string().trim().max(max).nullable().default(null);

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: z.string().min(1).max(64).nullable().default(null),
    name: z.string().trim().min(1).max(80),
    code: z.string().trim().regex(/^[A-Za-z0-9_-]{0,20}$/).nullable().default(null),
    address: text(200),
    phone: z.string().trim().regex(/^[0-9+ .()-]{0,20}$/).nullable().default(null),
    userIds: z.array(z.string().min(1).max(64)).max(500).default([]),
  }),
  z.object({ action: z.literal("default"), id: z.string().min(1).max(64) }),
  z.object({ action: z.literal("archive"), id: z.string().min(1).max(64) }),
]);

/** Quản lý chi nhánh (JSON only, settings:write). */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema, (input, user) => prisma.$transaction((tx) => {
    if (input.action === "default") return setDefaultBranch(tx, input.id, user.id);
    if (input.action === "archive") return archiveBranch(tx, input.id, user.id);
    return saveBranch(tx, { id: input.id, name: input.name, code: input.code || null, address: input.address || null, phone: input.phone || null, userIds: [...new Set(input.userIds)] }, user.id);
  }), { forbidden: "Bạn không có quyền sửa chi nhánh.", invalid: "Dữ liệu chi nhánh không hợp lệ.", duplicate: "Tên hoặc mã chi nhánh đã tồn tại.", failed: "Không thể lưu chi nhánh." });
}
