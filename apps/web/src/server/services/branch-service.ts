import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

export const BRANCH_COOKIE = "shoponline.branch";

type BranchUser = { id: string; role: string };

/** Branches the user may work in: assigned ones, or all active branches when none is assigned (and always all for ADMIN). */
export async function userBranches(db: Prisma.TransactionClient, user: BranchUser) {
  const all = await db.branch.findMany({ where: { status: "ACTIVE" }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true, code: true, isDefault: true, users: { select: { id: true } } } });
  const strip = (branch: (typeof all)[number]) => ({ id: branch.id, name: branch.name, code: branch.code, isDefault: branch.isDefault });
  if (user.role === "ADMIN") return all.map(strip);
  const assigned = all.filter((branch) => branch.users.some((item) => item.id === user.id));
  return (assigned.length ? assigned : all).map(strip);
}

/** The branch the user is working in now: the one chosen (cookie) if allowed, else their first branch. */
export async function resolveBranch(db: Prisma.TransactionClient, user: BranchUser, chosenId: string | null | undefined) {
  const branches = await userBranches(db, user);
  const current = branches.find((branch) => branch.id === chosenId) || branches[0] || null;
  return { current, branches };
}

/** Checks a branch id sent by a client before tagging a document with it. */
export async function assertBranchAccess(db: Prisma.TransactionClient, user: BranchUser, branchId: string) {
  const branches = await userBranches(db, user);
  if (!branches.some((branch) => branch.id === branchId)) throw new AdminFormError("BUSINESS_RULE_ERROR", "Bạn không làm việc ở chi nhánh này.");
}

export type BranchInput = { id: string | null; name: string; code: string | null; address: string | null; phone: string | null; userIds: string[] };

export async function saveBranch(tx: Prisma.TransactionClient, input: BranchInput, userId: string) {
  const users = input.userIds.length ? await tx.user.count({ where: { id: { in: input.userIds } } }) : 0;
  if (users !== input.userIds.length) throw new AdminFormError("VALIDATION_ERROR", "Có nhân viên không tồn tại.");
  const data = { name: input.name, code: input.code ? input.code.toUpperCase() : null, address: input.address, phone: input.phone };
  const connect = input.userIds.map((id) => ({ id }));
  if (input.id) {
    const current = await tx.branch.findUnique({ where: { id: input.id } });
    if (!current || current.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy chi nhánh.");
    const branch = await tx.branch.update({ where: { id: input.id }, data: { ...data, users: { set: connect } } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Branch", entityId: branch.id, description: `Cập nhật chi nhánh ${branch.name} (${input.userIds.length} nhân viên)` } });
    return { id: branch.id };
  }
  const hasDefault = await tx.branch.count({ where: { isDefault: true, status: "ACTIVE" } });
  const branch = await tx.branch.create({ data: { ...data, isDefault: !hasDefault, users: { connect } } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Branch", entityId: branch.id, description: `Tạo chi nhánh ${branch.name}` } });
  return { id: branch.id };
}

export async function setDefaultBranch(tx: Prisma.TransactionClient, id: string, userId: string) {
  const branch = await tx.branch.findUnique({ where: { id } });
  if (!branch || branch.status !== "ACTIVE") throw new AdminFormError("NOT_FOUND", "Không tìm thấy chi nhánh.");
  await tx.branch.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
  await tx.branch.update({ where: { id }, data: { isDefault: true } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Branch", entityId: id, description: `Đặt ${branch.name} làm chi nhánh mặc định` } });
  return { id };
}

/** Soft delete. The default branch and branches with an open cashier shift cannot be archived. */
export async function archiveBranch(tx: Prisma.TransactionClient, id: string, userId: string) {
  const branch = await tx.branch.findUnique({ where: { id } });
  if (!branch || branch.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy chi nhánh.");
  if (branch.isDefault) throw new AdminFormError("BUSINESS_RULE_ERROR", "Không thể ngừng chi nhánh mặc định. Đặt chi nhánh khác làm mặc định trước.");
  const openShifts = await tx.cashierShift.count({ where: { branchId: id, status: "OPEN" } });
  if (openShifts) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chi nhánh còn ca thu ngân chưa kết.");
  const stocked = await tx.branchStock.count({ where: { branchId: id, quantity: { gt: 0 } } });
  if (stocked) throw new AdminFormError("BUSINESS_RULE_ERROR", `Chi nhánh còn tồn ${stocked} mặt hàng. Chuyển hàng sang chi nhánh khác trước khi ngừng.`);
  const drafts = await tx.stockTransfer.count({ where: { status: "DRAFT", OR: [{ fromBranchId: id }, { toBranchId: id }] } });
  if (drafts) throw new AdminFormError("BUSINESS_RULE_ERROR", "Chi nhánh còn phiếu chuyển hàng tạm. Hoàn thành hoặc hủy trước.");
  await tx.branch.update({ where: { id }, data: { status: "ARCHIVED", name: `${branch.name} (ngừng ${id.slice(-4)})`, code: null, users: { set: [] } } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "Branch", entityId: id, description: `Ngừng hoạt động chi nhánh ${branch.name}` } });
  return { id };
}
