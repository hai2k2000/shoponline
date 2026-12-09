import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { handleAdminJson } from "@/lib/admin-json";
import { AdminFormError } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { MAX_SPREADSHEET_BYTES, readSpreadsheet, SpreadsheetError } from "@/lib/spreadsheet";
import { IMPORT_COLUMNS, importProducts } from "@/server/services/catalog-advanced-service";

const schema = z.object({
  action: z.enum(["preview", "commit"]),
  fileName: z.string().trim().min(1).max(200),
  // base64 of the uploaded file; 5MB file ≈ 6.7MB base64.
  data: z.string().min(1).max(Math.ceil((MAX_SPREADSHEET_BYTES * 4) / 3) + 8),
});

/**
 * Import hàng hóa từ Excel (.xlsx) hoặc CSV. The file travels as base64 inside JSON so the
 * endpoint keeps the JSON-only CSRF guard. preview = validate only; commit = write everything
 * in one transaction (nothing is written if any row is invalid).
 */
export async function POST(request: NextRequest) {
  return handleAdminJson(request, "products:write", schema, async (input, user) => {
    let sheet: string[][];
    try {
      sheet = readSpreadsheet(input.fileName, Buffer.from(input.data, "base64"));
    } catch (error) {
      if (error instanceof SpreadsheetError) throw new AdminFormError("VALIDATION_ERROR", error.message);
      throw error;
    }
    if (input.action === "commit" && !hasPermission(user, "inventory:write")) throw new AdminFormError("VALIDATION_ERROR", "Import cập nhật tồn kho cần quyền kho hàng.");
    const branchId = (await currentBranch(user)).current?.id ?? null;
    const result = await prisma.$transaction((tx) => importProducts(tx, sheet, user.id, input.action === "commit", branchId), { timeout: 120_000, maxWait: 10_000 });
    return { ...result, rows: result.rows.slice(0, 500) };
  }, { forbidden: "Bạn không có quyền import hàng hóa.", invalid: "File import không hợp lệ.", duplicate: "Mã hàng bị trùng.", failed: "Không thể import hàng hóa." });
}

/** File mẫu import (CSV có BOM để Excel mở đúng tiếng Việt). */
export async function GET() {
  const sample = [
    [...IMPORT_COLUMNS],
    ["SP-MAU-01", "Cà phê sữa đá", "Đồ uống", "12000", "29000", "100", "Ly", "10", "Đang bán", "8930000000017"],
    ["", "Bánh mì que", "Đồ ăn", "5000", "15000", "50", "Cái", "5", "Đang bán", ""],
  ];
  const csv = sample.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\r\n");
  return new NextResponse(`﻿${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="mau-import-hang-hoa.csv"' } });
}
