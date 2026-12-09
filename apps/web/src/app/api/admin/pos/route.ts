import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dispatchQueuedMessages } from "@/server/services/messaging-service";
import { createPosSale } from "@/server/services/pos-service";
import { currentBranch } from "@/lib/current-branch";

const money = z.number().finite().min(0).max(1_000_000_000_000);

const saleSchema = z.object({
  items: z.array(z.object({ productId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(100_000), unitId: z.string().min(1).max(64).nullable().default(null), optionIds: z.array(z.string().min(1).max(64)).max(10).default([]) })).min(1).max(200),
  priceBookId: z.string().min(1).max(64).nullable().default(null),
  surchargeIds: z.array(z.string().min(1).max(64)).max(10).nullable().default(null),
  customerId: z.string().min(1).max(64).nullable().default(null),
  discount: money.default(0),
  pointsUsed: z.number().int().min(0).max(100_000_000).default(0),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CARD"]).default("CASH"),
  amountPaid: money.nullable().default(null),
  cashReceived: money.nullable().default(null),
  reference: z.string().trim().max(80).nullable().default(null),
  note: z.string().trim().max(500).nullable().default(null),
});

/** Bán tại quầy. JSON only (the content type also keeps cross-site form posts out). */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "orders:write")) return NextResponse.json({ error: "Bạn không có quyền bán hàng." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  const parsed = saleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu đơn hàng không hợp lệ." }, { status: 400 });

  try {
    const branch = await currentBranch(user);
    const sale = await prisma.$transaction((tx) => createPosSale(tx, { ...parsed.data, branchId: branch.current?.id ?? null }, user.id));
    if (sale.customerName) after(() => dispatchQueuedMessages(prisma).catch((error) => console.error("Message dispatch failed", error)));
    return NextResponse.json({ sale });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    console.error("POS sale failed", error);
    return NextResponse.json({ error: "Không thể tạo đơn, vui lòng thử lại." }, { status: 500 });
  }
}
