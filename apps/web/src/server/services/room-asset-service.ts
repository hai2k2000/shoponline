/* Homestay: tài sản trong phòng hoặc khu chung của tòa nhà, và lịch sử sửa chữa. */
import type { Prisma, RoomAssetCondition } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import { createExpense } from "@/server/services/expense-service";

export const ASSET_CONDITION_LABELS: Record<RoomAssetCondition, string> = { GOOD: "Tốt", BROKEN: "Hỏng", REPAIRING: "Đang sửa" };
export const REPAIR_EXPENSE_CATEGORY = "Sửa chữa tài sản";

export type AssetInput = {
  id: string | null;
  code: string | null;
  name: string;
  group: string;
  roomId: string | null;
  buildingId: string | null;
  quantity: number;
  value: number;
  purchaseDate: Date | null;
  note: string | null;
  branchId: string | null;
};

/** Mã kế tiếp TS0001, TS0002… theo mã lớn nhất đang có. */
async function nextCode(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<Array<{ n: number | null }>>`SELECT max(substring(code from 3)::int) AS n FROM "RoomAsset" WHERE code ~ '^TS[0-9]+$'`;
  return `TS${String((rows[0]?.n ?? 0) + 1).padStart(4, "0")}`;
}

/** Vị trí đọc được: "Tòa A · Phòng 101" hoặc "Tòa A · Khu chung". */
async function placeOf(tx: Prisma.TransactionClient, roomId: string | null, buildingId: string | null) {
  const [room, building] = await Promise.all([
    roomId ? tx.room.findUnique({ where: { id: roomId }, select: { name: true } }) : null,
    buildingId ? tx.roomBuilding.findUnique({ where: { id: buildingId }, select: { name: true } }) : null,
  ]);
  return [building?.name, room?.name ?? (building ? "Khu chung" : null)].filter(Boolean).join(" · ");
}

export async function saveAsset(tx: Prisma.TransactionClient, input: AssetInput, userId: string) {
  const name = input.name.trim();
  const group = input.group.trim();
  if (!name || !group) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên và nhóm tài sản.");
  if (input.quantity < 1) throw new AdminFormError("VALIDATION_ERROR", "Số lượng phải từ 1.");
  // Tài sản trong phòng lấy tòa của phòng; khu chung cần chọn tòa.
  let buildingId = input.buildingId;
  if (input.roomId) {
    const room = await tx.room.findUnique({ where: { id: input.roomId }, select: { status: true, buildingId: true } });
    if (!room || room.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Phòng không còn sử dụng.");
    buildingId = room.buildingId;
  } else if (!buildingId) {
    throw new AdminFormError("VALIDATION_ERROR", "Chọn phòng, hoặc tòa nhà nếu tài sản ở khu chung.");
  } else {
    const building = await tx.roomBuilding.findUnique({ where: { id: buildingId }, select: { status: true } });
    if (!building || building.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Tòa nhà không còn sử dụng.");
  }
  const current = input.id ? await tx.roomAsset.findUnique({ where: { id: input.id } }) : null;
  if (input.id && (!current || current.status === "ARCHIVED")) throw new AdminFormError("NOT_FOUND", "Không tìm thấy tài sản.");
  const code = input.code?.trim() || current?.code || (await nextCode(tx));
  const duplicate = await tx.roomAsset.findFirst({ where: { code: { equals: code, mode: "insensitive" }, ...(current ? { id: { not: current.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", "Mã tài sản đã tồn tại.");
  const data = { code, name, group, roomId: input.roomId, buildingId, quantity: input.quantity, value: input.value, purchaseDate: input.purchaseDate, note: input.note?.trim() || null };
  const asset = current ? await tx.roomAsset.update({ where: { id: current.id }, data }) : await tx.roomAsset.create({ data: { ...data, branchId: input.branchId } });
  await tx.activityLog.create({ data: { userId, action: current ? "UPDATE" : "CREATE", entityType: "RoomAsset", entityId: asset.id, description: `${current ? "Cập nhật" : "Thêm"} tài sản ${asset.code} ${asset.name} (${await placeOf(tx, asset.roomId, asset.buildingId)})` } });
  return asset;
}

export async function archiveAsset(tx: Prisma.TransactionClient, id: string, userId: string) {
  const asset = await tx.roomAsset.findUnique({ where: { id } });
  if (!asset || asset.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy tài sản.");
  await tx.roomAsset.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "RoomAsset", entityId: id, description: `Thanh lý / ngừng theo dõi tài sản ${asset.code} ${asset.name}` } });
}

/** Báo hỏng, chuyển đang sửa hoặc xác nhận tốt; lý do ghi vào nhật ký. */
export async function setAssetCondition(tx: Prisma.TransactionClient, id: string, condition: RoomAssetCondition, note: string | null, userId: string) {
  const asset = await tx.roomAsset.findUnique({ where: { id } });
  if (!asset || asset.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy tài sản.");
  const updated = await tx.roomAsset.update({ where: { id }, data: { condition } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomAsset", entityId: id, description: `Tài sản ${asset.code} ${asset.name}: ${ASSET_CONDITION_LABELS[asset.condition]} → ${ASSET_CONDITION_LABELS[condition]}${note ? `. ${note}` : ""}` } });
  return updated;
}

/** Ghi một lần sửa: chi phí > 0 tạo Chi phí "Sửa chữa tài sản"; sửa xong thì tài sản về Tốt, chưa xong thì Đang sửa. */
export async function addRepair(tx: Prisma.TransactionClient, input: { assetId: string; description: string; vendor: string | null; cost: number; fixed: boolean }, userId: string) {
  const description = input.description.trim();
  if (!description) throw new AdminFormError("VALIDATION_ERROR", "Nhập nội dung sửa chữa.");
  if (input.cost < 0) throw new AdminFormError("VALIDATION_ERROR", "Chi phí không được âm.");
  const asset = await tx.roomAsset.findUnique({ where: { id: input.assetId } });
  if (!asset || asset.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy tài sản.");
  const place = await placeOf(tx, asset.roomId, asset.buildingId);
  const vendor = input.vendor?.trim() || null;
  const expense = input.cost > 0
    ? await createExpense(tx, { title: `Sửa ${asset.name} (${place})`, amount: input.cost, category: REPAIR_EXPENSE_CATEGORY, note: [asset.code, description, vendor].filter(Boolean).join(" · "), status: "ACTIVE" }, userId)
    : null;
  const repair = await tx.roomAssetRepair.create({ data: { assetId: asset.id, description, vendor, cost: input.cost, fixed: input.fixed, expenseId: expense?.id ?? null, createdById: userId } });
  await tx.roomAsset.update({ where: { id: asset.id }, data: { condition: input.fixed ? "GOOD" : "REPAIRING" } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "RoomAssetRepair", entityId: repair.id, description: `Sửa chữa ${asset.code} ${asset.name} (${place}): ${description}${input.cost > 0 ? `, chi phí ${new Intl.NumberFormat("vi-VN").format(input.cost)}` : ""}` } });
  return repair;
}

/** Lễ tân báo hỏng: chỉ chuyển tài sản đang Tốt sang Hỏng; sửa chữa và đổi tình trạng khác do quản lý làm. */
export async function reportBroken(tx: Prisma.TransactionClient, id: string, note: string | null, userId: string) {
  const asset = await tx.roomAsset.findUnique({ where: { id }, select: { condition: true, status: true } });
  if (!asset || asset.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy tài sản.");
  if (asset.condition !== "GOOD") throw new AdminFormError("BUSINESS_RULE_ERROR", "Tài sản này đã được báo hỏng hoặc đang sửa.");
  return setAssetCondition(tx, id, "BROKEN", note, userId);
}
