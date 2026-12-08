import { NextResponse, type NextRequest } from "next/server";
import type { StockDocType } from "@/generated/prisma/client";
import { z } from "zod";
import { hasPermission, type AdminPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { cancelStockDocument, completeStockDocument, saveStockDocument } from "@/server/services/stock-doc-service";

const id = z.string().min(1).max(64);
const qty = z.number().int().min(0).max(10_000_000);
const money = z.number().finite().min(0).max(1_000_000_000_000);
const text = (max: number) => z.string().trim().max(max).nullable().default(null);

const saveSchema = z.object({
  action: z.literal("save"),
  id: id.nullable().default(null),
  type: z.enum(["STOCKTAKE", "WRITE_OFF", "SUPPLIER_RETURN", "INTERNAL_USE"]),
  supplierId: id.nullable().default(null),
  purchaseOrderId: id.nullable().default(null),
  reason: text(120),
  note: text(500),
  refundAmount: money.nullable().default(null),
  complete: z.boolean().default(false),
  items: z.array(z.object({ productId: id, quantity: qty.nullable().optional(), actualQuantity: qty.nullable().optional(), unitCost: money.nullable().optional() })).min(1).max(500),
});
const docActionSchema = z.object({ action: z.enum(["complete", "cancel"]), id });
const bodySchema = z.discriminatedUnion("action", [saveSchema, docActionSchema]);

function permissionFor(type: StockDocType): AdminPermission {
  return type === "SUPPLIER_RETURN" ? "purchases:write" : "inventory:write";
}

/** Phiếu kho (kiểm kho, xuất hủy, trả hàng nhập). JSON only. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Phiên đăng nhập đã hết hạn." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu phiếu không hợp lệ." }, { status: 400 });
  const input = parsed.data;

  let type: StockDocType;
  if (input.action === "save") type = input.type;
  else {
    const doc = await prisma.stockDocument.findUnique({ where: { id: input.id }, select: { type: true } });
    if (!doc) return NextResponse.json({ error: "Không tìm thấy phiếu." }, { status: 404 });
    type = doc.type;
  }
  if (!hasPermission(user, permissionFor(type))) return NextResponse.json({ error: "Bạn không có quyền thao tác phiếu này." }, { status: 403 });

  const branchId = (await currentBranch(user)).current?.id ?? null;
  try {
    const doc = await prisma.$transaction((tx) => {
      if (input.action === "save") return saveStockDocument(tx, input, user.id, branchId);
      if (input.action === "complete") return completeStockDocument(tx, input.id, user.id);
      return cancelStockDocument(tx, input.id, user.id);
    });
    return NextResponse.json({ doc });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    console.error("Stock document failed", error);
    return NextResponse.json({ error: "Không thể lưu phiếu, vui lòng thử lại." }, { status: 500 });
  }
}
