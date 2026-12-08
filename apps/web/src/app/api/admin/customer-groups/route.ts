import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: z.string().min(1).max(64).nullable().default(null),
    name: z.string().trim().min(1).max(60),
    discountPercent: z.number().min(0).max(100),
    note: z.string().trim().max(300).nullable().default(null),
  }),
  z.object({ action: z.literal("archive"), id: z.string().min(1).max(64) }),
]);

/** Nhóm khách hàng. JSON only. Archiving keeps customers but unlinks them from the group. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "customers:write")) return NextResponse.json({ error: "Bạn không có quyền sửa nhóm khách hàng." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu nhóm không hợp lệ." }, { status: 400 });
  const input = parsed.data;

  try {
    const group = await prisma.$transaction(async (tx) => {
      if (input.action === "archive") {
        const current = await tx.customerGroup.findUnique({ where: { id: input.id } });
        if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy nhóm.");
        await tx.customer.updateMany({ where: { groupId: current.id }, data: { groupId: null, group: null } });
        // Free the unique name so a new group can reuse it.
        const archived = await tx.customerGroup.update({ where: { id: current.id }, data: { status: "ARCHIVED", name: `${current.name} (lưu trữ ${current.id.slice(-4)})` } });
        await tx.activityLog.create({ data: { userId: user.id, action: "ARCHIVE", entityType: "CustomerGroup", entityId: current.id, description: `Lưu trữ nhóm khách hàng ${current.name}` } });
        return archived;
      }
      const data = { name: input.name, discountPercent: input.discountPercent, note: input.note };
      if (input.id) {
        const current = await tx.customerGroup.findUnique({ where: { id: input.id } });
        if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy nhóm.");
        const updated = await tx.customerGroup.update({ where: { id: input.id }, data });
        if (current.name !== updated.name) await tx.customer.updateMany({ where: { groupId: updated.id }, data: { group: updated.name } });
        await tx.activityLog.create({ data: { userId: user.id, action: "UPDATE", entityType: "CustomerGroup", entityId: updated.id, description: `Cập nhật nhóm khách hàng ${updated.name}` } });
        return updated;
      }
      const created = await tx.customerGroup.create({ data });
      await tx.activityLog.create({ data: { userId: user.id, action: "CREATE", entityType: "CustomerGroup", entityId: created.id, description: `Tạo nhóm khách hàng ${created.name}` } });
      return created;
    });
    return NextResponse.json({ group: { id: group.id } });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "Tên nhóm đã tồn tại." }, { status: 422 });
    console.error("Customer group failed", error);
    return NextResponse.json({ error: "Không thể lưu nhóm." }, { status: 500 });
  }
}
