import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasPermission } from "@/lib/admin-api";
import { adminFeatureResponse } from "@/lib/admin-feature";
import { AdminFormError } from "@/lib/admin-form";
import { handleAdminJson } from "@/lib/admin-json";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const KINDS = ["GALLERY", "AROUND", "ROOM"] as const;
const KIND_LABEL = { GALLERY: "ảnh chung", AROUND: "ảnh quanh khu vực", ROOM: "ảnh phòng" };
const MAX_BIG = 1_500_000;
const MAX_THUMB = 300_000;
const isWebp = (b: Buffer) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), id, alt: z.string().trim().max(160), kind: z.enum(KINDS), roomTypeId: id.nullable().default(null) }),
  z.object({ action: z.literal("move"), id, direction: z.enum(["up", "down"]) }),
  z.object({ action: z.literal("delete"), id }),
  z.object({ action: z.literal("content"), intro: text(2000), around: text(1000), rules: text(2000) }),
]);
type Input = z.infer<typeof schema>;

async function checkRoom(kind: string, roomTypeId: string | null) {
  if (kind !== "ROOM") return null;
  if (!roomTypeId || !(await prisma.roomType.findUnique({ where: { id: roomTypeId }, select: { id: true } }))) throw new AdminFormError("VALIDATION_ERROR", "Chọn hạng phòng cho ảnh phòng.");
  return roomTypeId;
}

// Ảnh cùng nhóm (cùng loại, cùng hạng phòng) để sắp thứ tự.
const groupWhere = (p: { kind: string; roomTypeId: string | null }) => ({ kind: p.kind, roomTypeId: p.kind === "ROOM" ? p.roomTypeId : null });

async function run(input: Input, userId: string) {
  if (input.action === "content") {
    await prisma.$transaction([
      prisma.storeSetting.upsert({ where: { id: "default" }, update: { publicIntro: input.intro, publicAround: input.around, publicRules: input.rules }, create: { id: "default", publicIntro: input.intro, publicAround: input.around, publicRules: input.rules } }),
      prisma.activityLog.create({ data: { userId, action: "UPDATE", entityType: "StoreSetting", entityId: "default", description: "Sửa nội dung trang công khai" } }),
    ]);
    return { ok: true };
  }
  const photo = await prisma.sitePhoto.findUnique({ where: { id: input.id }, select: { id: true, kind: true, roomTypeId: true, sortOrder: true, alt: true } });
  if (!photo) throw new AdminFormError("NOT_FOUND", "Ảnh không còn.");
  if (input.action === "delete") {
    await prisma.$transaction([
      prisma.sitePhoto.delete({ where: { id: photo.id } }),
      prisma.activityLog.create({ data: { userId, action: "DELETE", entityType: "SitePhoto", entityId: photo.id, description: `Xóa ${KIND_LABEL[photo.kind as keyof typeof KIND_LABEL] || "ảnh"} trang công khai${photo.alt ? `: ${photo.alt}` : ""}` } }),
    ]);
    return { ok: true };
  }
  if (input.action === "move") {
    const neighbour = await prisma.sitePhoto.findFirst({
      where: { ...groupWhere(photo), sortOrder: input.direction === "up" ? { lt: photo.sortOrder } : { gt: photo.sortOrder } },
      orderBy: { sortOrder: input.direction === "up" ? "desc" : "asc" }, select: { id: true, sortOrder: true },
    });
    if (!neighbour) return { ok: true };
    await prisma.$transaction([
      prisma.sitePhoto.update({ where: { id: photo.id }, data: { sortOrder: neighbour.sortOrder } }),
      prisma.sitePhoto.update({ where: { id: neighbour.id }, data: { sortOrder: photo.sortOrder } }),
      prisma.activityLog.create({ data: { userId, action: "UPDATE", entityType: "SitePhoto", entityId: photo.id, description: "Đổi thứ tự ảnh trang công khai" } }),
    ]);
    return { ok: true };
  }
  const roomTypeId = await checkRoom(input.kind, input.roomTypeId);
  const moved = input.kind !== photo.kind || roomTypeId !== photo.roomTypeId;
  const last = moved ? await prisma.sitePhoto.aggregate({ where: groupWhere({ kind: input.kind, roomTypeId }), _max: { sortOrder: true } }) : null;
  await prisma.$transaction([
    prisma.sitePhoto.update({ where: { id: photo.id }, data: { alt: input.alt, kind: input.kind, roomTypeId, ...(last ? { sortOrder: (last._max.sortOrder ?? -1) + 1 } : {}) } }),
    prisma.activityLog.create({ data: { userId, action: "UPDATE", entityType: "SitePhoto", entityId: photo.id, description: `Sửa ảnh trang công khai${input.alt ? `: ${input.alt}` : ""}` } }),
  ]);
  return { ok: true };
}

async function upload(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "settings:write")) return NextResponse.json({ error: "Bạn không có quyền sửa trang công khai." }, { status: 403 });
  const blocked = await adminFeatureResponse("rooms");
  if (blocked) return blocked;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file"), thumbFile = form?.get("thumb");
  const kind = KINDS.find((k) => k === form?.get("kind"));
  const width = Number(form?.get("width")), height = Number(form?.get("height"));
  if (!(file instanceof Blob) || !(thumbFile instanceof Blob) || !kind || !(width > 0 && width <= 4000 && height > 0 && height <= 4000)) return NextResponse.json({ error: "Ảnh tải lên không hợp lệ." }, { status: 400 });
  if (file.size > MAX_BIG || thumbFile.size > MAX_THUMB) return NextResponse.json({ error: "Ảnh quá lớn sau khi nén, chọn ảnh khác." }, { status: 400 });
  const data = Buffer.from(await file.arrayBuffer()), thumb = Buffer.from(await thumbFile.arrayBuffer());
  if (!isWebp(data) || !isWebp(thumb)) return NextResponse.json({ error: "Trình duyệt chưa nén được ảnh sang WebP, thử Chrome hoặc Safari mới." }, { status: 400 });
  const alt = String(form?.get("alt") ?? "").trim().slice(0, 160);
  try {
    const roomTypeId = await checkRoom(kind, String(form?.get("roomTypeId") || "") || null);
    const last = await prisma.sitePhoto.aggregate({ where: groupWhere({ kind, roomTypeId }), _max: { sortOrder: true } });
    const photo = await prisma.sitePhoto.create({ data: { kind, roomTypeId, alt, width: Math.round(width), height: Math.round(height), data, thumb, sortOrder: (last._max.sortOrder ?? -1) + 1 }, select: { id: true } });
    await prisma.activityLog.create({ data: { userId: user.id, action: "CREATE", entityType: "SitePhoto", entityId: photo.id, description: `Tải ${KIND_LABEL[kind]} trang công khai${alt ? `: ${alt}` : ""}` } });
    return NextResponse.json({ ok: true, id: photo.id });
  } catch (error) {
    if (error instanceof AdminFormError) return NextResponse.json({ error: error.message }, { status: 422 });
    console.error("Không thể tải ảnh trang công khai", error);
    return NextResponse.json({ error: "Không thể lưu ảnh." }, { status: 500 });
  }
}

/** Ảnh và nội dung trang công khai: tải ảnh (multipart), sửa, đổi thứ tự, xóa, sửa nội dung (JSON). */
export async function POST(request: NextRequest) {
  if (request.headers.get("content-type")?.includes("multipart/form-data")) return upload(request);
  return handleAdminJson(request, "settings:write", schema, (input, user) => run(input, user.id),
    { forbidden: "Bạn không có quyền sửa trang công khai.", invalid: "Dữ liệu không hợp lệ.", failed: "Không thể lưu trang công khai.", feature: "rooms" });
}
