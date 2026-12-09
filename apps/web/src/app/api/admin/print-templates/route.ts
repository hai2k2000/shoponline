import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { AdminFormError } from "@/lib/admin-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sanitizeTemplate } from "@/lib/print-templates";

const type = z.enum(["ORDER", "PURCHASE", "STOCK_DOC", "CASH_VOUCHER", "TAB_BILL"]);
const id = z.string().min(1).max(64);
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.nullable().default(null),
    type,
    name: z.string().trim().min(1).max(80),
    paperSize: z.enum(["K80", "K58", "A5", "A4"]),
    content: z.string().min(1).max(100_000),
    isDefault: z.boolean().default(false),
  }),
  z.object({ action: z.literal("delete"), id }),
  z.object({ action: z.literal("default"), id }),
]);

async function makeDefault(tx: Prisma.TransactionClient, templateId: string, templateType: z.infer<typeof type>) {
  await tx.printTemplate.updateMany({ where: { type: templateType, id: { not: templateId } }, data: { isDefault: false } });
  await tx.printTemplate.update({ where: { id: templateId }, data: { isDefault: true } });
}

/** Thiết lập > Mẫu in. JSON only. Templates are configuration, so deleting one is a hard delete. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "settings:write")) return NextResponse.json({ error: "Bạn không có quyền sửa mẫu in." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 415 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu mẫu in không hợp lệ." }, { status: 400 });
  const input = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      if (input.action === "save") {
        const data = { name: input.name, paperSize: input.paperSize, content: sanitizeTemplate(input.content) };
        let template;
        if (input.id) {
          const current = await tx.printTemplate.findUnique({ where: { id: input.id } });
          if (!current) throw new AdminFormError("NOT_FOUND", "Không tìm thấy mẫu in.");
          if (current.type !== input.type) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không đổi được loại của mẫu in.");
          template = await tx.printTemplate.update({ where: { id: input.id }, data });
        } else {
          const count = await tx.printTemplate.count({ where: { type: input.type } });
          template = await tx.printTemplate.create({ data: { ...data, type: input.type, isDefault: count === 0 } });
        }
        if (input.isDefault) await makeDefault(tx, template.id, input.type);
        await tx.activityLog.create({ data: { userId: user.id, action: input.id ? "UPDATE_PRINT_TEMPLATE" : "CREATE_PRINT_TEMPLATE", entityType: "PrintTemplate", entityId: template.id, description: `${input.id ? "Cập nhật" : "Tạo"} mẫu in ${template.name}` } });
        return { id: template.id };
      }

      const template = await tx.printTemplate.findUnique({ where: { id: input.id } });
      if (!template) throw new AdminFormError("NOT_FOUND", "Không tìm thấy mẫu in.");
      if (input.action === "default") {
        await makeDefault(tx, template.id, template.type);
        await tx.activityLog.create({ data: { userId: user.id, action: "UPDATE_PRINT_TEMPLATE", entityType: "PrintTemplate", entityId: template.id, description: `Đặt mẫu in mặc định ${template.name}` } });
        return { id: template.id };
      }

      await tx.printTemplate.delete({ where: { id: template.id } });
      if (template.isDefault) {
        const next = await tx.printTemplate.findFirst({ where: { type: template.type }, orderBy: { updatedAt: "desc" } });
        if (next) await tx.printTemplate.update({ where: { id: next.id }, data: { isDefault: true } });
      }
      await tx.activityLog.create({ data: { userId: user.id, action: "DELETE_PRINT_TEMPLATE", entityType: "PrintTemplate", entityId: template.id, description: `Xóa mẫu in ${template.name}` } });
      return { id: template.id };
    });
    return NextResponse.json({ template: result });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: error.code === "NOT_FOUND" ? 404 : 422 });
    console.error("Print template failed", error);
    return NextResponse.json({ error: "Không thể lưu mẫu in, vui lòng thử lại." }, { status: 500 });
  }
}
