"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge, textareaClass } from "@/components/admin/ui";

type RoomType = {
  id: string; code: string; name: string;
  standardAdults: number; standardChildren: number; maxAdults: number; maxChildren: number;
  priceNight: number; priceSession: number; priceHour: number;
  extraHourPrice: number; extraAdultPrice: number; extraChildPrice: number;
  amenities: string | null; description: string | null; rooms: number;
};
type Room = { id: string; name: string; roomTypeId: string; area: string | null; sortOrder: number; note: string | null; cleanStatus: "CLEAN" | "DIRTY" };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const actionClass = "inline-flex min-h-9 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50";
const dangerClass = "inline-flex min-h-9 whitespace-nowrap items-center gap-1 rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50";

async function postRooms(body: unknown) {
  const response = await fetch("/api/admin/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return "Mất kết nối, vui lòng thử lại.";
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể lưu phòng.";
}

export function RoomsClient({ types, rooms, branchName, canWrite }: { types: RoomType[]; rooms: Room[]; branchName: string | null; canWrite: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"rooms" | "types">(types.length ? "rooms" : "types");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [cleanFilter, setCleanFilter] = useState("");
  const [editingType, setEditingType] = useState<RoomType | "new" | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | "new" | null>(null);
  const [error, setError] = useState("");
  const typeById = new Map(types.map((type) => [type.id, type]));
  const term = query.trim().toLowerCase();
  const filteredRooms = rooms.filter((room) => (!term || [room.name, room.area, room.note].some((value) => (value || "").toLowerCase().includes(term))) && (!typeFilter || room.roomTypeId === typeFilter) && (!cleanFilter || room.cleanStatus === cleanFilter));
  const filteredTypes = types.filter((type) => !term || type.name.toLowerCase().includes(term) || type.code.toLowerCase().includes(term));

  async function run(body: unknown, question?: string) {
    if (question && !confirm(question)) return;
    setError("");
    const failure = await postRooms(body);
    if (failure) setError(failure);
    else router.refresh();
  }

  const tabClass = (active: boolean) => `min-h-10 rounded-lg px-4 text-sm font-semibold ${active ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-100"}`;

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Bán hàng / Phòng lưu trú"
        title="Phòng lưu trú"
        description={`Hạng phòng, giá theo ngày đêm, buổi, giờ và danh sách phòng${branchName ? ` của ${branchName}` : ""}.`}
        action={canWrite ? (
          tab === "types"
            ? <Button onClick={() => setEditingType("new")}><Plus className="mr-2 size-4" />Thêm hạng phòng</Button>
            : <Button onClick={() => (types.length ? setEditingRoom("new") : setTab("types"))}><Plus className="mr-2 size-4" />Thêm phòng</Button>
        ) : null}
      />
      <div className="flex flex-wrap gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "rooms"} className={tabClass(tab === "rooms")} onClick={() => setTab("rooms")}>Phòng ({rooms.length})</button>
        <button type="button" role="tab" aria-selected={tab === "types"} className={tabClass(tab === "types")} onClick={() => setTab("types")}>Hạng phòng ({types.length})</button>
      </div>
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      {tab === "rooms" ? (
        <>
          <FilterBar resultText={`${filteredRooms.length} / ${rooms.length} phòng`}>
            <SearchField value={query} onChange={setQuery} placeholder="Tên phòng, khu, ghi chú" />
            <SelectField label="Hạng phòng" value={typeFilter} onChange={setTypeFilter}>
              <option value="">Tất cả</option>
              {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
            </SelectField>
            <SelectField label="Dọn phòng" value={cleanFilter} onChange={setCleanFilter}>
              <option value="">Tất cả</option>
              <option value="CLEAN">Sạch</option>
              <option value="DIRTY">Chưa dọn</option>
            </SelectField>
          </FilterBar>
          <DataPanel>
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Phòng</th>
                  <th className="px-4 py-3 font-semibold">Khu</th>
                  <th className="px-4 py-3 font-semibold">Hạng phòng</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá ngày đêm</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá giờ</th>
                  <th className="px-4 py-3 font-semibold">Dọn phòng</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredRooms.map((room) => {
                  const type = typeById.get(room.roomTypeId);
                  return (
                    <tr key={room.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                      <td className="px-4 py-3"><strong>{room.name}</strong>{room.note ? <p className="text-xs text-slate-500">{room.note}</p> : null}</td>
                      <td className="px-4 py-3">{room.area || "—"}</td>
                      <td className="px-4 py-3">{type?.name || "—"}</td>
                      <td className="px-4 py-3 text-right">{type ? money(type.priceNight) : "—"}</td>
                      <td className="px-4 py-3 text-right">{type ? money(type.priceHour) : "—"}</td>
                      <td className="px-4 py-3">{room.cleanStatus === "CLEAN" ? <StatusBadge tone="emerald">Sạch</StatusBadge> : <StatusBadge tone="amber">Chưa dọn</StatusBadge>}</td>
                      <td className="px-4 py-3">
                        {canWrite ? (
                          <div className="flex justify-end gap-2">
                            <button type="button" className={actionClass} onClick={() => void run({ action: "setClean", id: room.id, clean: room.cleanStatus !== "CLEAN" })}><Sparkles className="size-4" />{room.cleanStatus === "CLEAN" ? "Báo chưa dọn" : "Đã dọn"}</button>
                            <button type="button" className={actionClass} onClick={() => setEditingRoom(room)}><Pencil className="size-4" />Sửa</button>
                            <button type="button" className={dangerClass} onClick={() => void run({ action: "archiveRoom", id: room.id }, `Ngừng dùng ${room.name}?`)}><Trash2 className="size-4" />Ngừng dùng</button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filteredRooms.length ? <EmptyState title="Chưa có phòng" description={types.length ? "Thêm phòng và chọn hạng phòng cho từng phòng." : "Tạo hạng phòng trước (Phòng đôi, Bungalow...), rồi thêm phòng."} /> : null}
          </DataPanel>
        </>
      ) : (
        <>
          <FilterBar resultText={`${filteredTypes.length} / ${types.length} hạng phòng`}>
            <SearchField value={query} onChange={setQuery} placeholder="Mã, tên hạng phòng" />
          </FilterBar>
          <DataPanel>
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã</th>
                  <th className="px-4 py-3 font-semibold">Hạng phòng</th>
                  <th className="px-4 py-3 text-right font-semibold">SL phòng</th>
                  <th className="px-4 py-3 font-semibold">Sức chứa</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá ngày đêm</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá buổi</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá giờ</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredTypes.map((type) => (
                  <tr key={type.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-4 py-3">{type.code}</td>
                    <td className="px-4 py-3"><strong>{type.name}</strong>{type.amenities ? <p className="text-xs text-slate-500">{type.amenities}</p> : null}</td>
                    <td className="px-4 py-3 text-right">{type.rooms}</td>
                    <td className="whitespace-nowrap px-4 py-3">{type.standardAdults} lớn · {type.standardChildren} trẻ<p className="text-xs text-slate-500">Tối đa {type.maxAdults} lớn · {type.maxChildren} trẻ</p></td>
                    <td className="px-4 py-3 text-right">{money(type.priceNight)}</td>
                    <td className="px-4 py-3 text-right">{money(type.priceSession)}</td>
                    <td className="px-4 py-3 text-right">{money(type.priceHour)}</td>
                    <td className="px-4 py-3">
                      {canWrite ? (
                        <div className="flex justify-end gap-2">
                          <button type="button" className={actionClass} onClick={() => setEditingType(type)}><Pencil className="size-4" />Sửa</button>
                          <button type="button" className={dangerClass} onClick={() => void run({ action: "archiveType", id: type.id }, `Ngừng kinh doanh hạng phòng ${type.name}?`)}><Trash2 className="size-4" />Ngừng</button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredTypes.length ? <EmptyState title="Chưa có hạng phòng" description="Tạo hạng phòng với sức chứa và giá theo ngày đêm, buổi, giờ." /> : null}
          </DataPanel>
        </>
      )}
      {editingType ? <TypeModal type={editingType === "new" ? null : editingType} onClose={() => setEditingType(null)} onSaved={() => { setEditingType(null); router.refresh(); }} /> : null}
      {editingRoom ? <RoomModal room={editingRoom === "new" ? null : editingRoom} types={types} areas={[...new Set(rooms.map((room) => room.area).filter((area): area is string => Boolean(area)))]} onClose={() => setEditingRoom(null)} onSaved={() => { setEditingRoom(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

const NUMBER_FIELDS = [
  ["standardAdults", "Người lớn tiêu chuẩn"], ["standardChildren", "Trẻ em tiêu chuẩn"], ["maxAdults", "Người lớn tối đa"], ["maxChildren", "Trẻ em tối đa"],
  ["priceNight", "Giá ngày đêm"], ["priceSession", "Giá buổi"], ["priceHour", "Giá giờ"], ["extraHourPrice", "Phụ thu quá giờ / giờ"],
  ["extraAdultPrice", "Phụ thu thêm người lớn / đêm"], ["extraChildPrice", "Phụ thu thêm trẻ em / đêm"],
] as const;
type NumberKey = (typeof NUMBER_FIELDS)[number][0];

function TypeModal({ type, onClose, onSaved }: { type: RoomType | null; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(type?.code || "");
  const [name, setName] = useState(type?.name || "");
  const [numbers, setNumbers] = useState<Record<NumberKey, string>>(() => Object.fromEntries(NUMBER_FIELDS.map(([key]) => [key, String(type?.[key] ?? (key === "standardAdults" || key === "maxAdults" ? 2 : 0))])) as Record<NumberKey, string>);
  const [amenities, setAmenities] = useState(type?.amenities || "");
  const [description, setDescription] = useState(type?.description || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    if (!code.trim() || !name.trim()) return setError("Nhập mã và tên hạng phòng.");
    const values = Object.fromEntries(NUMBER_FIELDS.map(([key]) => [key, Math.max(0, Number(numbers[key]) || 0)]));
    setSaving(true);
    setError("");
    const failure = await postRooms({ action: "saveType", id: type?.id || null, code: code.trim(), name: name.trim(), ...values, amenities: amenities.trim() || null, description: description.trim() || null });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={type ? `Sửa ${type.name}` : "Thêm hạng phòng"} onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Mã hạng phòng *"><input className={inputClass} value={code} maxLength={30} onChange={(event) => setCode(event.target.value)} placeholder="DOUBLE" /></Field>
        <Field label="Tên hạng phòng *"><input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Phòng đôi" /></Field>
        {NUMBER_FIELDS.map(([key, label]) => (
          <Field key={key} label={label}><input className={inputClass} type="number" min={0} value={numbers[key]} onChange={(event) => setNumbers({ ...numbers, [key]: event.target.value })} /></Field>
        ))}
        <Field label="Tiện ích" wide><input className={inputClass} value={amenities} maxLength={300} onChange={(event) => setAmenities(event.target.value)} placeholder="Điều hòa, Wifi, Bồn tắm" /></Field>
        <Field label="Mô tả" wide><textarea className={textareaClass} value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function RoomModal({ room, types, areas, onClose, onSaved }: { room: Room | null; types: RoomType[]; areas: string[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(room?.name || "");
  const [roomTypeId, setRoomTypeId] = useState(room?.roomTypeId || types[0]?.id || "");
  const [area, setArea] = useState(room?.area || "");
  const [sortOrder, setSortOrder] = useState(String(room?.sortOrder ?? 0));
  const [note, setNote] = useState(room?.note || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    if (!name.trim()) return setError("Nhập tên phòng.");
    if (!roomTypeId) return setError("Chọn hạng phòng.");
    setSaving(true);
    setError("");
    const failure = await postRooms({ action: "saveRoom", id: room?.id || null, name: name.trim(), roomTypeId, area: area.trim() || null, sortOrder: Math.max(0, Number(sortOrder) || 0), note: note.trim() || null });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={room ? `Sửa ${room.name}` : "Thêm phòng"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Tên phòng *"><input className={inputClass} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="Phòng 101" /></Field>
        <Field label="Hạng phòng *">
          <select className={inputClass} value={roomTypeId} onChange={(event) => setRoomTypeId(event.target.value)}>
            {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </Field>
        <Field label="Khu">
          <input className={inputClass} value={area} maxLength={60} list="room-areas" onChange={(event) => setArea(event.target.value)} placeholder="Nhà chính" />
          <datalist id="room-areas">{areas.map((value) => <option key={value} value={value} />)}</datalist>
        </Field>
        <Field label="Thứ tự hiển thị"><input className={inputClass} type="number" min={0} max={9999} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></Field>
        <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
