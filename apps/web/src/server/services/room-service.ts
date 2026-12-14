import type { Prisma } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";

/* ------------------------------------------------------------------ */
/* Homestay: tòa nhà, hạng phòng và phòng lưu trú                       */
/* ------------------------------------------------------------------ */

export type BuildingInput = { id: string | null; name: string; address: string | null; phone: string | null; note: string | null; sortOrder: number; branchId: string | null };

export async function saveBuilding(tx: Prisma.TransactionClient, input: BuildingInput, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên tòa nhà.");
  const current = input.id ? await tx.roomBuilding.findUnique({ where: { id: input.id } }) : null;
  if (input.id && (!current || current.status === "ARCHIVED")) throw new AdminFormError("NOT_FOUND", "Không tìm thấy tòa nhà.");
  const branchId = current ? current.branchId : input.branchId;
  const duplicate = await tx.roomBuilding.findFirst({ where: { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId, ...(current ? { id: { not: current.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", "Đã có tòa nhà cùng tên.");
  const data = { name, address: input.address?.trim() || null, phone: input.phone?.replace(/[^\d+ ]/g, "").trim() || null, note: input.note?.trim() || null, sortOrder: input.sortOrder };
  const row = current ? await tx.roomBuilding.update({ where: { id: current.id }, data }) : await tx.roomBuilding.create({ data: { ...data, branchId } });
  await tx.activityLog.create({ data: { userId, action: current ? "UPDATE" : "CREATE", entityType: "RoomBuilding", entityId: row.id, description: `${current ? "Cập nhật" : "Tạo"} tòa nhà ${row.name}${row.address ? ` (${row.address})` : ""}` } });
  return row;
}

export async function archiveBuilding(tx: Prisma.TransactionClient, id: string, userId: string) {
  const row = await tx.roomBuilding.findUnique({ where: { id } });
  if (!row || row.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy tòa nhà.");
  const rooms = await tx.room.count({ where: { buildingId: id, status: "ACTIVE" } });
  if (rooms) throw new AdminFormError("BUSINESS_RULE_ERROR", `Tòa nhà còn ${rooms} phòng. Chuyển hoặc ngừng dùng các phòng trước.`);
  const types = await tx.roomType.count({ where: { buildingId: id, status: "ACTIVE" } });
  if (types) throw new AdminFormError("BUSINESS_RULE_ERROR", `Tòa nhà còn ${types} hạng phòng riêng. Ngừng hoặc chuyển các hạng phòng trước.`);
  await tx.roomBuilding.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "RoomBuilding", entityId: id, description: `Ngừng dùng tòa nhà ${row.name}` } });
}

async function activeBuilding(tx: Prisma.TransactionClient, id: string | null | undefined) {
  if (!id) return null;
  const building = await tx.roomBuilding.findUnique({ where: { id } });
  if (!building || building.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Tòa nhà không còn sử dụng.");
  return building;
}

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
  /** Hạng phòng riêng của một tòa (null = dùng chung). */
  buildingId?: string | null;
};

export async function saveRoomType(tx: Prisma.TransactionClient, input: RoomTypeInput, userId: string) {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!code || !name) throw new AdminFormError("VALIDATION_ERROR", "Nhập mã và tên hạng phòng.");
  if (input.maxAdults < input.standardAdults || input.maxChildren < input.standardChildren) throw new AdminFormError("VALIDATION_ERROR", "Sức chứa tối đa phải lớn hơn hoặc bằng sức chứa tiêu chuẩn.");
  if (input.priceNight <= 0 && input.priceSession <= 0 && input.priceHour <= 0) throw new AdminFormError("VALIDATION_ERROR", "Nhập ít nhất một mức giá (ngày đêm, buổi hoặc giờ).");
  const building = await activeBuilding(tx, input.buildingId);
  const buildingId = building?.id ?? null;
  const duplicate = await tx.roomType.findFirst({ where: { OR: [{ code: { equals: code, mode: "insensitive" } }, { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId: input.branchId, buildingId }], ...(input.id ? { id: { not: input.id } } : {}) }, select: { code: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", duplicate.code.toLowerCase() === code.toLowerCase() ? "Mã hạng phòng đã tồn tại." : "Đã có hạng phòng cùng tên.");
  const data = {
    code, name,
    standardAdults: input.standardAdults, standardChildren: input.standardChildren, maxAdults: input.maxAdults, maxChildren: input.maxChildren,
    priceNight: input.priceNight, priceSession: input.priceSession, priceHour: input.priceHour,
    extraHourPrice: input.extraHourPrice, extraAdultPrice: input.extraAdultPrice, extraChildPrice: input.extraChildPrice,
    amenities: input.amenities, description: input.description, buildingId,
  };
  if (input.id) {
    const before = await tx.roomType.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy hạng phòng.");
    if (buildingId) {
      const outside = await tx.room.count({ where: { roomTypeId: before.id, status: "ACTIVE", OR: [{ buildingId: null }, { buildingId: { not: buildingId } }] } });
      if (outside) throw new AdminFormError("BUSINESS_RULE_ERROR", `Còn ${outside} phòng thuộc hạng này nằm ngoài ${building!.name}. Chuyển phòng về tòa này trước.`);
    }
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

export async function saveRoom(tx: Prisma.TransactionClient, input: { id: string | null; name: string; roomTypeId: string; buildingId?: string | null; area: string | null; sortOrder: number; note: string | null; branchId: string | null }, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên phòng.");
  const type = await tx.roomType.findUnique({ where: { id: input.roomTypeId } });
  if (!type || type.status !== "ACTIVE") throw new AdminFormError("VALIDATION_ERROR", "Hạng phòng không còn kinh doanh.");
  // Hạng phòng riêng của một tòa: phòng phải ở tòa đó (bỏ trống thì lấy tòa của hạng phòng).
  const building = await activeBuilding(tx, input.buildingId || type.buildingId);
  if (type.buildingId && building?.id !== type.buildingId) throw new AdminFormError("VALIDATION_ERROR", `${type.name} là hạng phòng riêng của tòa khác. Chọn đúng tòa nhà.`);
  const buildingId = building?.id ?? null;
  const branchId = input.id ? (await tx.room.findUnique({ where: { id: input.id }, select: { branchId: true } }))?.branchId ?? null : input.branchId;
  const duplicate = await tx.room.findFirst({ where: { name: { equals: name, mode: "insensitive" }, status: "ACTIVE", branchId, buildingId, ...(input.id ? { id: { not: input.id } } : {}) }, select: { id: true } });
  if (duplicate) throw new AdminFormError("VALIDATION_ERROR", building ? `${building.name} đã có phòng cùng tên.` : "Đã có phòng cùng tên.");
  const data = { name, roomTypeId: type.id, buildingId, area: input.area?.trim() || null, sortOrder: input.sortOrder, note: input.note };
  if (input.id) {
    const before = await tx.room.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy phòng.");
    const room = await tx.room.update({ where: { id: input.id }, data });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "Room", entityId: room.id, description: `Cập nhật phòng ${room.name}` } });
    return room;
  }
  const room = await tx.room.create({ data: { ...data, branchId } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "Room", entityId: room.id, description: `Tạo phòng ${room.name} (${type.name}${building ? `, ${building.name}` : ""})` } });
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

/* ------------------------------------------------------------------ */
/* Bảng giá linh hoạt: cuối tuần, mùa, dịp lễ                            */
/* ------------------------------------------------------------------ */

export type PriceBookInput = {
  id: string | null;
  name: string;
  weekdays: number[];
  startDate: string | null;
  endDate: string | null;
  priority: number;
  items: Array<{ roomTypeId: string; priceNight: number | null; priceSession: number | null; priceHour: number | null }>;
  branchId: string | null;
};

/** Ngày YYYY-MM-DD -> 0h giờ Việt Nam. */
const vnMidnight = (date: string) => new Date(`${date}T00:00:00+07:00`);

export async function savePriceBook(tx: Prisma.TransactionClient, input: PriceBookInput, userId: string) {
  const name = input.name.trim();
  if (!name) throw new AdminFormError("VALIDATION_ERROR", "Nhập tên bảng giá.");
  const weekdays = [...new Set(input.weekdays)].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
  if (input.startDate && input.endDate && input.endDate < input.startDate) throw new AdminFormError("VALIDATION_ERROR", "Ngày kết thúc phải sau ngày bắt đầu.");
  const items = input.items.filter((item) => item.priceNight != null || item.priceSession != null || item.priceHour != null);
  if (!items.length) throw new AdminFormError("VALIDATION_ERROR", "Nhập giá cho ít nhất một hạng phòng.");
  if (new Set(items.map((item) => item.roomTypeId)).size !== items.length) throw new AdminFormError("VALIDATION_ERROR", "Mỗi hạng phòng chỉ có một dòng giá.");
  const types = await tx.roomType.count({ where: { id: { in: items.map((item) => item.roomTypeId) }, status: "ACTIVE" } });
  if (types !== items.length) throw new AdminFormError("VALIDATION_ERROR", "Có hạng phòng không còn kinh doanh.");
  const data = {
    name,
    weekdays: weekdays.join(","),
    startDate: input.startDate ? vnMidnight(input.startDate) : null,
    endDate: input.endDate ? vnMidnight(input.endDate) : null,
    priority: input.priority,
  };
  const rows = items.map((item) => ({ roomTypeId: item.roomTypeId, priceNight: item.priceNight, priceSession: item.priceSession, priceHour: item.priceHour }));
  if (input.id) {
    const before = await tx.roomPriceBook.findUnique({ where: { id: input.id } });
    if (!before || before.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng giá.");
    await tx.roomPriceBookItem.deleteMany({ where: { bookId: input.id } });
    const book = await tx.roomPriceBook.update({ where: { id: input.id }, data: { ...data, items: { create: rows } } });
    await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomPriceBook", entityId: book.id, description: `Cập nhật bảng giá phòng ${book.name} (${rows.length} hạng phòng)` } });
    return { id: book.id };
  }
  const book = await tx.roomPriceBook.create({ data: { ...data, branchId: input.branchId, items: { create: rows } } });
  await tx.activityLog.create({ data: { userId, action: "CREATE", entityType: "RoomPriceBook", entityId: book.id, description: `Tạo bảng giá phòng ${book.name} (${rows.length} hạng phòng)` } });
  return { id: book.id };
}

/** Bật / tắt bảng giá (tắt = ngừng áp dụng, giữ lại để bật lại). */
export async function setPriceBookActive(tx: Prisma.TransactionClient, id: string, active: boolean, userId: string) {
  const book = await tx.roomPriceBook.findUnique({ where: { id } });
  if (!book || book.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng giá.");
  await tx.roomPriceBook.update({ where: { id }, data: { status: active ? "ACTIVE" : "HIDDEN" } });
  await tx.activityLog.create({ data: { userId, action: "UPDATE", entityType: "RoomPriceBook", entityId: id, description: `${active ? "Áp dụng" : "Tạm ngừng"} bảng giá phòng ${book.name}` } });
}

export async function archivePriceBook(tx: Prisma.TransactionClient, id: string, userId: string) {
  const book = await tx.roomPriceBook.findUnique({ where: { id } });
  if (!book || book.status === "ARCHIVED") throw new AdminFormError("NOT_FOUND", "Không tìm thấy bảng giá.");
  await tx.roomPriceBook.update({ where: { id }, data: { status: "ARCHIVED" } });
  await tx.activityLog.create({ data: { userId, action: "ARCHIVE", entityType: "RoomPriceBook", entityId: id, description: `Xóa bảng giá phòng ${book.name}` } });
}
