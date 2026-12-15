"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink, FileText, Pencil, Trash2, Upload } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SelectField, StatusBadge } from "@/components/admin/ui";

type Kind = "GALLERY" | "AROUND" | "ROOM";
type Photo = { id: string; kind: string; roomTypeId: string | null; alt: string; width: number; height: number };
type RoomType = { id: string; name: string };
type Content = { intro: string; around: string; rules: string };

const KIND_LABEL: Record<string, string> = { GALLERY: "Ảnh chung", AROUND: "Quanh khu vực", ROOM: "Ảnh phòng" };
const textareaClass = `${inputClass} h-auto min-h-28 py-2 leading-6`;

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/site-photos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

/** Thu nhỏ ảnh trong trình duyệt sang WebP: ảnh lớn tối đa 1600px, ảnh nhỏ 640px. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const draw = (max: number, quality: number) => {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise<{ blob: Blob; width: number; height: number }>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve({ blob, width: canvas.width, height: canvas.height }) : reject(new Error("toBlob"))), "image/webp", quality));
  };
  const big = await draw(1600, 0.82);
  const thumb = await draw(640, 0.75);
  bitmap.close();
  return { big, thumb };
}

export function WebsiteClient({ photos, roomTypes, content, canWrite }: { photos: Photo[]; roomTypes: RoomType[]; content: Content; canWrite: boolean }) {
  const router = useRouter();
  const [group, setGroup] = useState("");
  const [editing, setEditing] = useState<Photo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [contentOpen, setContentOpen] = useState(false);
  const [error, setError] = useState("");
  const roomName = (id: string | null) => roomTypes.find((r) => r.id === id)?.name || "Hạng phòng đã ẩn";
  const groupOf = (p: Photo) => (p.kind === "ROOM" ? `ROOM:${p.roomTypeId}` : p.kind);
  const filtered = photos.filter((p) => !group || groupOf(p) === group);

  async function act(body: unknown) {
    setError("");
    const message = await post(body);
    if (message) setError(message);
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thiết lập / Trang công khai"
        title="Trang công khai"
        description="Ảnh và nội dung trang homestay khách xem khi mở tên miền. Tên, giá, tiện nghi lấy từ Thiết lập và Phòng lưu trú. Nhóm nào chưa có ảnh thì trang dùng ảnh mẫu."
        action={
          <div className="flex flex-wrap gap-2">
            <a href="/?xem=khach" target="_blank" rel="noopener" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50"><ExternalLink className="size-4" />Xem trang khách</a>
            {canWrite ? <Button variant="outline" onClick={() => setContentOpen(true)}><FileText className="mr-2 size-4" />Sửa nội dung</Button> : null}
            {canWrite ? <Button onClick={() => setUploading(true)}><Upload className="mr-2 size-4" />Tải ảnh</Button> : null}
          </div>
        }
      />
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${photos.length} ảnh`}>
        <SelectField label="Nhóm ảnh" value={group} onChange={setGroup}>
          <option value="">Tất cả</option>
          <option value="GALLERY">Ảnh chung (bộ ảnh đầu trang)</option>
          <option value="AROUND">Quanh khu vực</option>
          {roomTypes.map((r) => <option key={r.id} value={`ROOM:${r.id}`}>Phòng: {r.name}</option>)}
        </SelectField>
      </FilterBar>
      <DataPanel>
        {filtered.length ? (
          <ul className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((p) => (
              <li key={p.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ DB, đã nén sẵn */}
                <img src={`/api/public/photos/${p.id}?s=thumb`} alt={p.alt} className="aspect-[4/3] w-full bg-slate-100 object-cover" loading="lazy" />
                <div className="grid gap-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={p.kind === "ROOM" ? "blue" : p.kind === "AROUND" ? "amber" : "emerald"}>{p.kind === "ROOM" ? roomName(p.roomTypeId) : KIND_LABEL[p.kind]}</StatusBadge>
                    <span className="text-xs text-slate-500">{p.width}×{p.height}</span>
                  </div>
                  <p className="line-clamp-2 min-h-10 text-slate-700">{p.alt || <span className="text-slate-400">Chưa có mô tả ảnh</span>}</p>
                  {canWrite ? (
                    <div className="flex gap-2">
                      <button type="button" aria-label="Đưa lên trước" onClick={() => void act({ action: "move", id: p.id, direction: "up" })} className="grid size-9 place-items-center rounded-lg border border-slate-300 hover:bg-slate-50"><ArrowLeft className="size-4" /></button>
                      <button type="button" aria-label="Đưa ra sau" onClick={() => void act({ action: "move", id: p.id, direction: "down" })} className="grid size-9 place-items-center rounded-lg border border-slate-300 hover:bg-slate-50"><ArrowRight className="size-4" /></button>
                      <button type="button" onClick={() => setEditing(p)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
                      <button type="button" aria-label="Xóa ảnh" onClick={() => { if (window.confirm("Xóa ảnh này khỏi trang công khai? Không khôi phục được.")) void act({ action: "delete", id: p.id }); }} className="grid size-9 place-items-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={photos.length ? "Nhóm này chưa có ảnh" : "Chưa có ảnh thật"} description="Trang công khai đang dùng ảnh mẫu cho nhóm này. Bấm Tải ảnh để thay bằng ảnh của homestay." />
        )}
      </DataPanel>
      {uploading ? <UploadModal roomTypes={roomTypes} onClose={() => setUploading(false)} onDone={() => { setUploading(false); router.refresh(); }} /> : null}
      {editing ? <EditModal photo={editing} roomTypes={roomTypes} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
      {contentOpen ? <ContentModal content={content} onClose={() => setContentOpen(false)} onSaved={() => { setContentOpen(false); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function KindFields({ kind, setKind, roomTypeId, setRoomTypeId, roomTypes }: { kind: Kind; setKind: (k: Kind) => void; roomTypeId: string; setRoomTypeId: (v: string) => void; roomTypes: RoomType[] }) {
  return (
    <>
      <Field label="Nhóm ảnh *">
        <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="GALLERY">Ảnh chung (bộ ảnh đầu trang)</option>
          <option value="ROOM">Ảnh phòng</option>
          <option value="AROUND">Quanh khu vực</option>
        </select>
      </Field>
      {kind === "ROOM" ? (
        <Field label="Hạng phòng *">
          <select className={inputClass} value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
            <option value="">Chọn hạng phòng</option>
            {roomTypes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
      ) : null}
    </>
  );
}

function UploadModal({ roomTypes, onClose, onDone }: { roomTypes: RoomType[]; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<Kind>("GALLERY");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [alt, setAlt] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function save() {
    if (busy) return;
    if (!files.length) return setError("Chọn ít nhất một ảnh.");
    if (kind === "ROOM" && !roomTypeId) return setError("Chọn hạng phòng.");
    setError("");
    for (const [i, file] of files.entries()) {
      setBusy(`Đang tải ${i + 1}/${files.length}...`);
      try {
        const { big, thumb } = await shrink(file);
        const body = new FormData();
        body.set("file", big.blob, "photo.webp");
        body.set("thumb", thumb.blob, "thumb.webp");
        body.set("width", String(big.width));
        body.set("height", String(big.height));
        body.set("kind", kind);
        body.set("roomTypeId", kind === "ROOM" ? roomTypeId : "");
        body.set("alt", alt.trim());
        const response = await fetch("/api/admin/site-photos", { method: "POST", body });
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(data.error || "Không thể lưu ảnh.");
      } catch (err) {
        setBusy("");
        return setError(`Ảnh ${file.name}: ${err instanceof Error && err.message !== "toBlob" ? err.message : "không đọc được ảnh này."}${i ? ` Đã tải xong ${i} ảnh trước đó.` : ""}`);
      }
    }
    onDone();
  }

  return (
    <ModalShell title="Tải ảnh lên trang công khai" onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={Boolean(busy)} onClick={() => void save()}>{busy || "Tải lên"}</Button></>}>
      <div className="grid gap-4 text-sm">
        <KindFields kind={kind} setKind={setKind} roomTypeId={roomTypeId} setRoomTypeId={setRoomTypeId} roomTypes={roomTypes} />
        <Field label="Ảnh *">
          <input className={`${inputClass} py-1.5`} type="file" accept="image/*" multiple onChange={(e) => setFiles([...(e.target.files || [])])} />
          <span className="text-xs text-slate-500">{files.length ? `${files.length} ảnh đã chọn. ` : ""}Chọn được nhiều ảnh; ảnh được thu nhỏ trước khi tải lên.</span>
        </Field>
        <Field label="Mô tả ảnh (cho khách khiếm thị và Google)">
          <input className={inputClass} value={alt} maxLength={160} placeholder="Ví dụ: Phòng đôi nhìn ra ruộng bậc thang" onChange={(e) => setAlt(e.target.value)} />
        </Field>
        {error ? <p role="alert" className="font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function EditModal({ photo, roomTypes, onClose, onSaved }: { photo: Photo; roomTypes: RoomType[]; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<Kind>(photo.kind as Kind);
  const [roomTypeId, setRoomTypeId] = useState(photo.roomTypeId || "");
  const [alt, setAlt] = useState(photo.alt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (busy) return;
    if (kind === "ROOM" && !roomTypeId) return setError("Chọn hạng phòng.");
    setBusy(true);
    const message = await post({ action: "update", id: photo.id, alt: alt.trim(), kind, roomTypeId: kind === "ROOM" ? roomTypeId : null });
    setBusy(false);
    if (message) setError(message);
    else onSaved();
  }

  return (
    <ModalShell title="Sửa ảnh" onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ DB */}
        <img src={`/api/public/photos/${photo.id}?s=thumb`} alt={photo.alt} className="max-h-56 w-full rounded-lg bg-slate-100 object-contain" />
        <KindFields kind={kind} setKind={setKind} roomTypeId={roomTypeId} setRoomTypeId={setRoomTypeId} roomTypes={roomTypes} />
        <Field label="Mô tả ảnh"><input className={inputClass} value={alt} maxLength={160} onChange={(e) => setAlt(e.target.value)} /></Field>
        {error ? <p role="alert" className="font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function ContentModal({ content, onClose, onSaved }: { content: Content; onClose: () => void; onSaved: () => void }) {
  const [intro, setIntro] = useState(content.intro);
  const [around, setAround] = useState(content.around);
  const [rules, setRules] = useState(content.rules);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (busy) return;
    setBusy(true);
    const message = await post({ action: "content", intro, around, rules });
    setBusy(false);
    if (message) setError(message);
    else onSaved();
  }

  return (
    <ModalShell title="Nội dung trang công khai" subtitle="Để trống ô nào thì trang dùng câu mặc định." onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm">
        <Field label="Giới thiệu chỗ nghỉ"><textarea className={textareaClass} value={intro} maxLength={2000} placeholder="Mỗi đoạn một dòng. Trống: câu tự tạo từ số hạng phòng và giá." onChange={(e) => setIntro(e.target.value)} /></Field>
        <Field label="Quanh khu vực"><textarea className={textareaClass} value={around} maxLength={1000} placeholder="Ví dụ: Ruộng bậc thang, bản làng và những con đèo mây phủ, ngay quanh homestay." onChange={(e) => setAround(e.target.value)} /></Field>
        <Field label="Quy định chung thêm"><textarea className={textareaClass} value={rules} maxLength={2000} placeholder={"Mỗi dòng: Nhãn: nội dung\nThanh toán: Tiền mặt hoặc chuyển khoản\nThú cưng: Không nhận thú cưng"} onChange={(e) => setRules(e.target.value)} /></Field>
        <p className="text-xs text-slate-500">Giờ nhận phòng 14:00 và trả phòng 12:00 theo giờ đặt phòng của hệ thống nên luôn hiện.</p>
        {error ? <p role="alert" className="font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
