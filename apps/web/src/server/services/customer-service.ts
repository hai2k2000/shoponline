import type { Prisma, RecordStatus } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

export type CustomerInput = {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  source: string | null;
  group: string | null;
  groupId?: string | null;
  birthday?: Date | null;
  gender?: string | null;
  notes: string | null;
  status: RecordStatus;
};

/** Links the customer to a CustomerGroup; the legacy `group` text mirrors the group name. */
async function withGroup(tx: Prisma.TransactionClient, input: CustomerInput) {
  const { groupId, ...rest } = input;
  if (groupId) {
    const group = await tx.customerGroup.findUnique({ where: { id: groupId } });
    if (!group || group.status === "ARCHIVED") throw new AdminFormError("BUSINESS_RULE_ERROR", "Nhóm khách hàng không hợp lệ.");
    return { ...rest, groupId: group.id, group: group.name };
  }
  const name = input.group?.trim();
  const group = name ? await tx.customerGroup.findUnique({ where: { name } }) : null;
  return { ...rest, groupId: group?.id ?? null, group: name || null };
}

export async function createCustomer(tx: Prisma.TransactionClient, input: CustomerInput, userId: string) {
  const customer = await tx.customer.create({ data: await withGroup(tx, input) });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Customer", entityId: customer.id, description: `Tạo khách hàng ${customer.name}` } });
  return customer;
}

export async function updateCustomer(tx: Prisma.TransactionClient, id: string, input: CustomerInput, userId: string) {
  const customer = await tx.customer.update({ where: { id }, data: await withGroup(tx, input) });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Customer", entityId: customer.id, description: `Cập nhật khách hàng ${customer.name}` } });
  return customer;
}

export async function archiveCustomer(tx: Prisma.TransactionClient, id: string, userId: string) {
  const customer = await tx.customer.findUnique({ where: { id } });
  if (!customer) throw new AdminFormError("NOT_FOUND", "Không tìm thấy khách hàng.");
  const archived = await tx.customer.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "Customer", entityId: archived.id, description: `Lưu trữ khách hàng ${archived.name}` } });
  return archived;
}
