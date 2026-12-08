import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminJson } from "@/lib/admin-json";
import { currentBranch } from "@/lib/current-branch";
import { prisma } from "@/lib/prisma";
import { archiveArea, archiveTable, saveArea, saveTable } from "@/server/services/table-service";

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("saveArea"), id: id.nullable().default(null), name: z.string().trim().min(1).max(60), sortOrder: z.number().int().min(0).max(9999).default(0) }),
  z.object({ action: z.literal("archiveArea"), id }),
  z.object({ action: z.literal("saveTable"), id: id.nullable().default(null), name: z.string().trim().min(1).max(60), areaId: id.nullable().default(null), seats: z.number().int().min(1).max(200).default(4), sortOrder: z.number().int().min(0).max(9999).default(0), note: z.string().trim().max(200).nullable().default(null) }),
  z.object({ action: z.literal("archiveTable"), id }),
]);

/** Thiết lập phòng bàn (JSON only). Bàn mới thuộc chi nhánh đang làm việc. */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "settings:write", schema,
    async (input, user) => {
      const branchId = (await currentBranch(user)).current?.id ?? null;
      return prisma.$transaction(async (tx) => {
        switch (input.action) {
          case "saveArea": return saveArea(tx, { ...input, branchId }, user.id);
          case "archiveArea": return archiveArea(tx, input.id, user.id);
          case "saveTable": return saveTable(tx, { ...input, note: input.note || null, branchId }, user.id);
          default: return archiveTable(tx, input.id, user.id);
        }
      });
    },
    { forbidden: "Bạn không có quyền thiết lập phòng bàn.", invalid: "Dữ liệu phòng bàn không hợp lệ.", duplicate: "Tên bị trùng.", failed: "Không thể lưu phòng bàn." });
}
