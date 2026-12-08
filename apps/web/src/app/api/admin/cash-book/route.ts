import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { vnDateFromIso } from "@/lib/store-settings";
import { cancelCashVoucher, createCashVoucher } from "@/server/services/cash-book-service";

const createSchema = z.object({
  action: z.literal("create"),
  type: z.enum(["RECEIPT", "PAYMENT"]),
  fund: z.enum(["CASH", "BANK"]),
  category: z.string().trim().min(1).max(80),
  amount: z.number().finite().positive().max(1_000_000_000_000),
  partnerName: z.string().trim().max(120).nullable().default(null),
  note: z.string().trim().max(500).nullable().default(null),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
});
const cancelSchema = z.object({ action: z.literal("cancel"), id: z.string().min(1).max(64) });
const bodySchema = z.discriminatedUnion("action", [createSchema, cancelSchema]);

/** Phiếu thu / phiếu chi lập tay trong Sổ quỹ. JSON only. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "finance:write")) return NextResponse.json({ error: "Bạn không có quyền lập phiếu thu chi." }, { status: 403 });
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

  const branch = await currentBranch(user);
  try {
    const voucher = await prisma.$transaction((tx) => {
      if (input.action === "cancel") return cancelCashVoucher(tx, input.id, user.id);
      // A past date is recorded at noon Vietnam time of that day; today keeps the current time.
      const occurredAt = input.occurredOn ? pastDay(input.occurredOn) : null;
      return createCashVoucher(tx, { ...input, occurredAt }, user.id, { branchId: branch.current?.id ?? null });
    });
    return NextResponse.json({ voucher: { id: voucher.id, code: voucher.code } });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    console.error("Cash voucher failed", error);
    return NextResponse.json({ error: "Không thể lưu phiếu, vui lòng thử lại." }, { status: 500 });
  }
}

function pastDay(iso: string) {
  const start = vnDateFromIso(iso);
  const now = new Date();
  if (start.getTime() > now.getTime()) throw new AdminFormError("VALIDATION_ERROR", "Ngày lập phiếu không được ở tương lai.");
  if (now.getTime() - start.getTime() < 24 * 60 * 60 * 1000) return now;
  return new Date(start.getTime() + 12 * 60 * 60 * 1000);
}
