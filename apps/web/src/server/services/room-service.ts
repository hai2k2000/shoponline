import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/* ------------------------------------------------------------------ */
/* Homestay: hạng phòng và phòng lưu trú                                */
/* ------------------------------------------------------------------ */

export type RoomTypeInput = {
  id: string | null;
  code: string;
  name: string;
  standardAdults: number;
  standardChildren: number;
  maxAdults: number;
  maxChildren: number;
  priceNight: number;
  priceSession: number;
  priceHour: number;
  extraHourPrice: number;
  extraAdultPrice: number;
  extraChildPrice: number;
  amenities: string | null;
  description: string | null;
  branchId: string | null;
};

export async function saveRoomType(tx: Prisma.TransactionClient, input: RoomTypeInput, userId: string) {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!code || !name) throw new AdminFormError("VALIDATION_ERROR", "Nhập mã và tên hạng phòng.");
  if (input.maxAdults < input.standardAdults || input.maxChildren < input.standardChildren) throw new AdminFormError("VALIDATION_ERROR", "Sức chứa tối đa phải lớn hơn hoặc bằng sức chứa tiêu chuẩn.");
  if (input.priceNight <= 0 && input.priceSession <= 0 && input.priceHour <= 0) throw new AdminFormError("VALIDATION_ERROR", "Nhập ít nhất một mức giá (ngày đêm, buổi hoặc giờ).");
  const duplicate = await tx.roomType.findFirst({ where: { OR: [{ code: { equals: code, mode: "insensitive" } }, { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId: input.branchId }], ...(input.id ? { id: { not: input.id } } : {}) }, select: { code: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", duplicate.code.toLowerCase() === code.toLowerCase() ? "Mã hạng phòng đã tồn tại." : "Đã có hạng phòng cùng tên.");
  const data = {
    code, name,
    standardAdults: input.standardAdults, standardChildren: input.standardChildren, maxAdults: input.maxAdults, maxChildren: input.maxChildren,
    priceNight: input.priceNight, priceSession: input.priceSession, priceHour: input.priceHour,
    extraHourPrice: input.extraHourPrice, extraAdultPrice: input.extraAdultPrice, extraChildPrice: input.extraChildPrice,
    amenities: input.amenities, description: input.description,
  };
  if (input.id) {
    const before = await tx.roomType.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy hạng phòng.");
    const type = await tx.roomType.update({ where: { id: input.id }, data });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomType", entityId: type.id, description: `Cập nhật hạng phòng ${type.name}` } });
    return type;
  }
  const type = await tx.roomType.create({ data: { ...data, branchId: input.branchId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "RoomType", entityId: type.id, description: `Tạo hạng phòng ${type.name}` } });
  return type;
}

export async function archiveRoomType(tx: Prisma.TransactionClient, id: string, userId: string) {
  const type = await tx.roomType.findUnique({ where: { id } });
  if (!type || type.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy hạng phòng.");
  const rooms = await tx.room.count({ where: { roomTypeId: id, status: "ACTIVE" } });
  if (rooms) throw new AdminFormError("BUSINESS_RULE_ERROR", `Hạng phòng còn ${rooms} phòng. Chuyển hoặc ngừng dùng các phòng trước.`);
  await tx.roomType.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "RoomType", entityId: id, description: `Ngừng kinh doanh hạng phòng ${type.name}` } });
}

export async function saveRoom(tx: Prisma.TransactionClient, input: { id: string | null; name: string; roomTypeId: string; area: string | null; sortOrder: number; note: string | null; branchId: string | null }, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên phòng.");
  const type = await tx.roomType.findUnique({ where: { id: input.roomTypeId } });
  if (!type || type.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Hạng phòng không còn kinh doanh.");
  const branchId = input.id ? (await tx.room.findUnique({ where: { id: input.id }, select: { branchId: true } }))?.branchId ?? null : input.branchId;
  const duplicate = await tx.room.findFirst({ where: { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", "Đã có phòng cùng tên.");
  const data = { name, roomTypeId: type.id, area: input.area?.trim() || null, sortOrder: input.sortOrder, note: input.note };
  if (input.id) {
    const before = await tx.room.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng.");
    const room = await tx.room.update({ where: { id: input.id }, data });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Room", entityId: room.id, description: `Cập nhật phòng ${room.name}` } });
    return room;
  }
  const room = await tx.room.create({ data: { ...data, branchId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Room", entityId: room.id, description: `Tạo phòng ${room.name} (${type.name})` } });
  return room;
}

export async function archiveRoom(tx: Prisma.TransactionClient, id: string, userId: string) {
  const room = await tx.room.findUnique({ where: { id } });
  if (!room || room.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng.");
  await tx.room.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "Room", entityId: id, description: `Ngừng dùng phòng ${room.name}` } });
}

export async function setRoomClean(tx: Prisma.TransactionClient, id: string, clean: boolean, userId: string) {
  const room = await tx.room.findUnique({ where: { id } });
  if (!room || room.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng.");
  const cleanStatus = clean ? "CLEAN" : "DIRTY";
  if (room.cleanStatus === cleanStatus) return room;
  const updated = await tx.room.update({ where: { id }, data: { cleanStatus } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Room", entityId: id, description: `${room.name}: ${clean ? "đã dọn sạch" : "chưa dọn"}` } });
  return updated;
}
