"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { WEEKDAY_LABELS } from "@/lib/room-pricing";
import { RoomDetailModal } from "@/components/admin/RoomDetailModal";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge, textareaClass } from "@/components/admin/ui";

type Building = { id: string; name: string; address: string | null; phone: string | null; note: string | null; sortOrder: number; rooms: number };
type RoomType = {
  id: string; code: string; name: string; buildingId: string | null;
  standardAdults: number; standardChildren: number; maxAdults: number; maxChildren: number;
  priceNight: number; priceSession: number; priceHour: number;
  extraHourPrice: number; extraAdultPrice: number; extraChildPrice: number;
  amenities: string | null; description: string | null; rooms: number;
};
type PriceItem = { roomTypeId: string; priceNight: number | null; priceSession: number | null; priceHour: number | null };
type PriceBook = { id: string; name: string; active: boolean; priority: number; weekdays: number[]; startDate: string | null; endDate: string | null; items: PriceItem[] };
type Room = { id: string; name: string; roomTypeId: string; buildingId: string | null; area: string | null; sortOrder: number; note: string | null; cleanStatus: "CLEAN" | "DIRTY"; assets: number; brokenAssets: number };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const actionClass = "inline-flex min-h-9 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50";
const dangerClass = "inline-flex min-h-9 whitespace-nowrap items-center gap-1 rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50";

async function postRooms(body: unknown) {
  const response = await fetch("/api/admin/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return "Mất kết nối, vui lòng thử lại.";
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể lưu phòng.";
}

export function RoomsClient({ buildings, types, rooms, books, branchName, canWrite }: { buildings: Building[]; types: RoomType[]; rooms: Room[]; books: PriceBook[]; branchName: string | null; canWrite: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"rooms" | "types" | "prices" | "buildings">(types.length ? "rooms" : "types");
  const [editingBuilding, setEditingBuilding] = useState<Building | "new" | null>(null);
  const [buildingFilter, setBuildingFilter] = useState("");
  const [editingBook, setEditingBook] = useState<PriceBook | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<Room | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [cleanFilter, setCleanFilter] = useState("");
  const [editingType, setEditingType] = useState<RoomType | "new" | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | "new" | null>(null);
  const [error, setError] = useState("");
  const typeById = new Map(types.map((type) => [type.id, type]));
  const buildingName = new Map(buildings.map((building) => [building.id, building.name]));
  const term = query.trim().toLowerCase();
  const filteredRooms = rooms.filter((room) => (!term || [room.name, room.area, room.note, room.buildingId ? buildingName.get(room.buildingId) : ""].some((value) => (value || "").toLowerCase().includes(term))) && (!typeFilter || room.roomTypeId === typeFilter) && (!cleanFilter || room.cleanStatus === cleanFilter) && (!buildingFilter || (buildingFilter === "none" ? !room.buildingId : room.buildingId === buildingFilter)));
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
        description={`Tòa nhà, hạng phòng, giá theo ngày đêm, buổi, giờ và danh sách phòng${branchName ? ` của ${branchName}` : ""}.`}
        action={canWrite ? (
          tab === "buildings"
            ? <Button onClick={() => setEditingBuilding("new")}><Plus className="mr-2 size-4" />Thêm tòa nhà</Button>
            : tab === "prices"
            ? <Button onClick={() => (types.length ? setEditingBook("new") : setTab("types"))}><Plus className="mr-2 size-4" />Thêm bảng giá</Button>
            : tab === "types"
            ? <Button onClick={() => setEditingType("new")}><Plus className="mr-2 size-4" />Thêm hạng phòng</Button>
            : <Button onClick={() => (types.length ? setEditingRoom("new") : setTab("types"))}><Plus className="mr-2 size-4" />Thêm phòng</Button>
        ) : null}
      />
      <div className="flex flex-wrap gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "rooms"} className={tabClass(tab === "rooms")} onClick={() => setTab("rooms")}>Phòng ({rooms.length})</button>
        <button type="button" role="tab" aria-selected={tab === "types"} className={tabClass(tab === "types")} onClick={() => setTab("types")}>Hạng phòng ({types.length})</button>
        <button type="button" role="tab" aria-selected={tab === "prices"} className={tabClass(tab === "prices")} onClick={() => setTab("prices")}>Bảng giá ({books.length})</button>
        <button type="button" role="tab" aria-selected={tab === "buildings"} className={tabClass(tab === "buildings")} onClick={() => setTab("buildings")}>Tòa nhà ({buildings.length})</button>
      </div>
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      {tab === "buildings" ? (
        <BuildingsView buildings={buildings} canWrite={canWrite} onEdit={setEditingBuilding} onRun={run} />
      ) : tab === "prices" ? (
        <PriceBooksView books={books} types={types} canWrite={canWrite} onEdit={setEditingBook} onRun={run} />
      ) : tab === "rooms" ? (
        <>
          <FilterBar resultText={`${filteredRooms.length} / ${rooms.length} phòng`}>
            <SearchField value={query} onChange={setQuery} placeholder="Tên phòng, tòa nhà, tầng, ghi chú" />
            {buildings.length ? (
              <SelectField label="Tòa nhà" value={buildingFilter} onChange={setBuildingFilter}>
                <option value="">Tất cả</option>
                {buildings.map((building) => <option key={building.id} value={building.id}>{building.name}</option>)}
                <option value="none">Chưa gán tòa</option>
              </SelectField>
            ) : null}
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
                  <th className="px-4 py-3 font-semibold">Tòa nhà</th>
                  <th className="px-4 py-3 font-semibold">Tầng / khu</th>
                  <th className="px-4 py-3 font-semibold">Hạng phòng</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá ngày đêm</th>
                  <th className="px-4 py-3 text-right font-semibold">Giá giờ</th>
                  <th className="px-4 py-3 font-semibold">Dọn phòng</th>
                  <th className="px-4 py-3 font-semibold">Tài sản</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredRooms.map((room) => {
                  const type = typeById.get(room.roomTypeId);
                  return (
                    <tr key={room.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                      <td className="px-4 py-3"><button type="button" className="cursor-pointer text-left font-semibold text-teal-700 hover:underline" onClick={() => setViewing(room)}>{room.name}</button>{room.note ? <p className="text-xs text-slate-500">{room.note}</p> : null}</td>
                      <td className="px-4 py-3">{room.buildingId ? buildingName.get(room.buildingId) : "—"}</td>
                      <td className="px-4 py-3">{room.area || "—"}</td>
                      <td className="px-4 py-3">{type?.name || "—"}</td>
                      <td className="px-4 py-3 text-right">{type ? money(type.priceNight) : "—"}</td>
                      <td className="px-4 py-3 text-right">{type ? money(type.priceHour) : "—"}</td>
                      <td className="px-4 py-3">{room.cleanStatus === "CLEAN" ? <StatusBadge tone="emerald">Sạch</StatusBadge> : <StatusBadge tone="amber">Chưa dọn</StatusBadge>}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <a className="font-semibold text-teal-700 hover:underline" href={`/admin/room-assets?room=${room.id}`}>{room.assets ? `${room.assets} tài sản` : "Chưa có"}</a>
                        {room.brokenAssets ? <p className="text-xs font-semibold text-red-700">{room.brokenAssets} hỏng / đang sửa</p> : null}
                      </td>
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
                    <td className="px-4 py-3"><strong>{type.name}</strong><p className="text-xs text-slate-500">{type.buildingId ? `Riêng ${buildingName.get(type.buildingId) || ""}` : "Dùng chung mọi tòa"}{type.amenities ? ` · ${type.amenities}` : ""}</p></td>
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
      {editingBook ? <PriceBookModal book={editingBook === "new" ? null : editingBook} types={types} onClose={() => setEditingBook(null)} onSaved={() => { setEditingBook(null); router.refresh(); }} /> : null}
      {editingBuilding ? <BuildingModal building={editingBuilding === "new" ? null : editingBuilding} onClose={() => setEditingBuilding(null)} onSaved={() => { setEditingBuilding(null); router.refresh(); }} /> : null}
      {editingType ? <TypeModal type={editingType === "new" ? null : editingType} buildings={buildings} onClose={() => setEditingType(null)} onSaved={() => { setEditingType(null); router.refresh(); }} /> : null}
      {editingRoom ? <RoomModal room={editingRoom === "new" ? null : editingRoom} types={types} buildings={buildings} defaultBuildingId={buildingFilter && buildingFilter !== "none" ? buildingFilter : ""} areas={[...new Set(rooms.map((room) => room.area).filter((area): area is string => Boolean(area)))]} onClose={() => setEditingRoom(null)} onSaved={() => { setEditingRoom(null); router.refresh(); }} /> : null}
      {viewing ? <RoomDetailModal roomId={viewing.id} title={viewing.name} onClose={() => setViewing(null)} /> : null}
    </AdminPage>
  );
}

const NUMBER_FIELDS = [
  ["standardAdults", "Người lớn tiêu chuẩn"], ["standardChildren", "Trẻ em tiêu chuẩn"], ["maxAdults", "Người lớn tối đa"], ["maxChildren", "Trẻ em tối đa"],
  ["priceNight", "Giá ngày đêm"], ["priceSession", "Giá buổi"], ["priceHour", "Giá giờ"], ["extraHourPrice", "Phụ thu quá giờ / giờ"],
  ["extraAdultPrice", "Phụ thu thêm người lớn / đêm"], ["extraChildPrice", "Phụ thu thêm trẻ em / đêm"],
] as const;
type NumberKey = (typeof NUMBER_FIELDS)[number][0];

function TypeModal({ type, buildings, onClose, onSaved }: { type: RoomType | null; buildings: Building[]; onClose: () => void; onSaved: () => void }) {
  const [code, setCode] = useState(type?.code || "");
  const [buildingId, setBuildingId] = useState(type?.buildingId || "");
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
    const failure = await postRooms({ action: "saveType", id: type?.id || null, code: code.trim(), name: name.trim(), ...values, amenities: amenities.trim() || null, description: description.trim() || null, buildingId: buildingId || null });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={type ? `Sửa ${type.name}` : "Thêm hạng phòng"} onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Mã hạng phòng *"><input className={inputClass} value={code} maxLength={30} onChange={(event) => setCode(event.target.value)} placeholder="DOUBLE" /></Field>
        <Field label="Tên hạng phòng *"><input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Phòng đôi" /></Field>
        {buildings.length ? (
          <Field label="Áp dụng cho tòa nhà" wide>
            <select className={inputClass} value={buildingId} onChange={(event) => setBuildingId(event.target.value)}>
              <option value="">Dùng chung mọi tòa</option>
              {buildings.map((building) => <option key={building.id} value={building.id}>Riêng {building.name}</option>)}
            </select>
          </Field>
        ) : null}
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

function RoomModal({ room, types, buildings, defaultBuildingId, areas, onClose, onSaved }: { room: Room | null; types: RoomType[]; buildings: Building[]; defaultBuildingId: string; areas: string[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(room?.name || "");
  const [buildingId, setBuildingId] = useState(room?.buildingId || defaultBuildingId);
  /** Hạng phòng dùng được ở tòa đang chọn: hạng dùng chung và hạng riêng của tòa đó. */
  const usable = types.filter((type) => !type.buildingId || type.buildingId === buildingId);
  const [roomTypeId, setRoomTypeId] = useState(room?.roomTypeId || usable[0]?.id || "");
  const chooseBuilding = (value: string) => {
    setBuildingId(value);
    if (!types.some((type) => type.id === roomTypeId && (!type.buildingId || type.buildingId === value))) setRoomTypeId(types.find((type) => !type.buildingId || type.buildingId === value)?.id || "");
  };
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
    const failure = await postRooms({ action: "saveRoom", id: room?.id || null, name: name.trim(), roomTypeId, buildingId: buildingId || null, area: area.trim() || null, sortOrder: Math.max(0, Number(sortOrder) || 0), note: note.trim() || null });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={room ? `Sửa ${room.name}` : "Thêm phòng"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Tên phòng *"><input className={inputClass} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="Phòng 101" /></Field>
        {buildings.length ? (
          <Field label="Tòa nhà">
            <select className={inputClass} value={buildingId} onChange={(event) => chooseBuilding(event.target.value)}>
              <option value="">Chưa gán tòa</option>
              {buildings.map((building) => <option key={building.id} value={building.id}>{building.name}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label="Hạng phòng *">
          <select className={inputClass} value={roomTypeId} onChange={(event) => setRoomTypeId(event.target.value)}>
            {usable.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </Field>
        <Field label="Tầng / khu">
          <input className={inputClass} value={area} maxLength={60} list="room-areas" onChange={(event) => setArea(event.target.value)} placeholder="Tầng 1" />
          <datalist id="room-areas">{areas.map((value) => <option key={value} value={value} />)}</datalist>
        </Field>
        <Field label="Thứ tự hiển thị"><input className={inputClass} type="number" min={0} max={9999} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></Field>
        <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function bookScope(book: PriceBook) {
  const days = book.weekdays.length ? book.weekdays.map((day) => WEEKDAY_LABELS[day]).join(", ") : "Mọi ngày";
  const fmt = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
  const range = book.startDate || book.endDate ? `${book.startDate ? fmt(book.startDate) : "…"} – ${book.endDate ? fmt(book.endDate) : "…"}` : "Không giới hạn ngày";
  return `${days} · ${range}`;
}

function PriceBooksView({ books, types, canWrite, onEdit, onRun }: { books: PriceBook[]; types: RoomType[]; canWrite: boolean; onEdit: (book: PriceBook) => void; onRun: (body: unknown, question?: string) => Promise<void> }) {
  const typeName = new Map(types.map((type) => [type.id, type.name]));
  const price = (value: number | null) => (value == null ? "—" : money(value));
  return (
    <DataPanel>
      <p className="border-b border-slate-100 px-4 py-3 text-sm text-slate-600">Giá cơ sở lấy ở tab Hạng phòng. Bảng giá áp cho ngày khớp thứ trong tuần và khoảng ngày; nhiều bảng cùng khớp thì lấy bảng có ưu tiên cao nhất. Ngày đêm tính giá riêng từng đêm.</p>
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="bg-slate-100 text-slate-600">
          <tr>
            <th className="px-4 py-3 font-semibold">Bảng giá</th>
            <th className="px-4 py-3 font-semibold">Hạng phòng: ngày đêm / buổi / giờ</th>
            <th className="px-4 py-3 text-right font-semibold">Ưu tiên</th>
            <th className="px-4 py-3 font-semibold">Trạng thái</th>
            <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {books.map((book) => (
            <tr key={book.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
              <td className="px-4 py-3"><strong>{book.name}</strong><p className="text-xs text-slate-500">{bookScope(book)}</p></td>
              <td className="px-4 py-3">{book.items.map((item) => <p key={item.roomTypeId}>{typeName.get(item.roomTypeId) || "Hạng đã ngừng"}: {price(item.priceNight)} / {price(item.priceSession)} / {price(item.priceHour)}</p>)}</td>
              <td className="px-4 py-3 text-right">{book.priority}</td>
              <td className="px-4 py-3">{book.active ? <StatusBadge tone="emerald">Đang áp dụng</StatusBadge> : <StatusBadge tone="slate">Tạm ngừng</StatusBadge>}</td>
              <td className="px-4 py-3">
                {canWrite ? (
                  <div className="flex justify-end gap-2">
                    <button type="button" className={actionClass} onClick={() => void onRun({ action: "setPriceBookActive", id: book.id, active: !book.active })}>{book.active ? "Tạm ngừng" : "Áp dụng"}</button>
                    <button type="button" className={actionClass} onClick={() => onEdit(book)}><Pencil className="size-4" />Sửa</button>
                    <button type="button" className={dangerClass} onClick={() => void onRun({ action: "archivePriceBook", id: book.id }, `Xóa bảng giá ${book.name}? Đặt phòng đã lưu giữ nguyên tiền dự kiến.`)}><Trash2 className="size-4" />Xóa</button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!books.length ? <EmptyState title="Chưa có bảng giá" description="Tạo bảng giá cuối tuần (T7, CN) hoặc mùa, dịp lễ (khoảng ngày) để giá tự đổi khi đặt phòng." /> : null}
    </DataPanel>
  );
}

function PriceBookModal({ book, types, onClose, onSaved }: { book: PriceBook | null; types: RoomType[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(book?.name || "");
  const [weekdays, setWeekdays] = useState<number[]>(book?.weekdays || []);
  const [startDate, setStartDate] = useState(book?.startDate || "");
  const [endDate, setEndDate] = useState(book?.endDate || "");
  const [priority, setPriority] = useState(String(book?.priority ?? 0));
  const text = (value: number | null | undefined) => (value == null ? "" : String(value));
  const [prices, setPrices] = useState<Record<string, { priceNight: string; priceSession: string; priceHour: string }>>(() => Object.fromEntries(types.map((type) => {
    const item = book?.items.find((row) => row.roomTypeId === type.id);
    return [type.id, { priceNight: text(item?.priceNight), priceSession: text(item?.priceSession), priceHour: text(item?.priceHour) }];
  })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const toggleDay = (day: number) => setWeekdays(weekdays.includes(day) ? weekdays.filter((value) => value !== day) : [...weekdays, day]);
  const num = (value: string) => (value.trim() === "" ? null : Math.max(0, Math.round(Number(value) || 0)));

  async function save() {
    if (saving) return;
    if (!name.trim()) return setError("Nhập tên bảng giá.");
    if (startDate && endDate && endDate < startDate) return setError("Ngày kết thúc phải sau ngày bắt đầu.");
    const items = types.map((type) => ({ roomTypeId: type.id, priceNight: num(prices[type.id].priceNight), priceSession: num(prices[type.id].priceSession), priceHour: num(prices[type.id].priceHour) })).filter((item) => item.priceNight != null || item.priceSession != null || item.priceHour != null);
    if (!items.length) return setError("Nhập giá cho ít nhất một hạng phòng.");
    setSaving(true);
    setError("");
    const failure = await postRooms({ action: "savePriceBook", id: book?.id || null, name: name.trim(), weekdays, startDate: startDate || null, endDate: endDate || null, priority: Math.min(100, Math.max(0, Number(priority) || 0)), items });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  const quick = (label: string, days: number[], level: number) => <button type="button" className={actionClass} onClick={() => { setWeekdays(days); if (!name.trim()) setName(label); setPriority(String(level)); }}>{label}</button>;
  return (
    <ModalShell title={book ? `Sửa ${book.name}` : "Thêm bảng giá"} onClose={onClose} width="max-w-3xl" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap gap-2">{quick("Giá cuối tuần", [5, 6], 5)}{quick("Giá mùa, dịp lễ", [], 10)}</div>
        <div className="grid gap-3 md:grid-cols-[1fr_8rem]">
          <Field label="Tên bảng giá *"><input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Giá cuối tuần" /></Field>
          <Field label="Ưu tiên"><input className={inputClass} type="number" min={0} max={100} value={priority} onChange={(event) => setPriority(event.target.value)} /></Field>
        </div>
        <fieldset className="grid gap-2">
          <legend className="font-semibold">Thứ áp dụng (không chọn = mọi ngày)</legend>
          <div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <label key={day} className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 ${weekdays.includes(day) ? "border-teal-500 bg-teal-50" : "border-slate-300"}`}>
              <input type="checkbox" checked={weekdays.includes(day)} onChange={() => toggleDay(day)} />{WEEKDAY_LABELS[day]}
            </label>
          ))}</div>
          <p className="text-xs text-slate-500">Ngày đêm: giá theo ngày bắt đầu mỗi đêm (đêm Thứ sáu, Thứ bảy là cuối tuần). Buổi, giờ: theo ngày nhận phòng.</p>
        </fieldset>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Từ ngày"><input className={inputClass} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></Field>
          <Field label="Đến ngày"><input className={inputClass} type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></Field>
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[560px] text-left">
            <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2">Hạng phòng</th><th className="px-3 py-2">Ngày đêm</th><th className="px-3 py-2">Buổi</th><th className="px-3 py-2">Giờ</th></tr></thead>
            <tbody>
              {types.map((type) => (
                <tr key={type.id} className="border-t border-slate-100">
                  <td className="min-w-40 px-3 py-2"><strong>{type.name}</strong><p className="whitespace-nowrap text-xs text-slate-500">Cơ sở {money(type.priceNight)} / {money(type.priceSession)} / {money(type.priceHour)}</p></td>
                  {(["priceNight", "priceSession", "priceHour"] as const).map((key) => (
                    <td key={key} className="px-3 py-2"><input className={inputClass} type="number" min={0} value={prices[type.id][key]} placeholder="Giá cơ sở" aria-label={`${type.name} ${key}`} onChange={(event) => setPrices({ ...prices, [type.id]: { ...prices[type.id], [key]: event.target.value } })} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function BuildingsView({ buildings, canWrite, onEdit, onRun }: { buildings: Building[]; canWrite: boolean; onEdit: (building: Building) => void; onRun: (body: unknown, question?: string) => Promise<void> }) {
  return (
    <DataPanel>
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="bg-slate-100 text-slate-600">
          <tr>
            <th className="px-4 py-3 font-semibold">Tòa nhà</th>
            <th className="px-4 py-3 font-semibold">Địa chỉ</th>
            <th className="px-4 py-3 font-semibold">Điện thoại</th>
            <th className="px-4 py-3 text-right font-semibold">Số phòng</th>
            <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {buildings.map((building) => (
            <tr key={building.id} className="border-t border-slate-100 hover:bg-slate-50/60">
              <td className="px-4 py-3"><strong>{building.name}</strong>{building.note ? <p className="text-xs text-slate-500">{building.note}</p> : null}</td>
              <td className="px-4 py-3">{building.address || "—"}</td>
              <td className="whitespace-nowrap px-4 py-3">{building.phone || "—"}</td>
              <td className="px-4 py-3 text-right">{building.rooms}</td>
              <td className="px-4 py-3">
                {canWrite ? (
                  <div className="flex justify-end gap-2">
                    <button type="button" className={actionClass} onClick={() => onEdit(building)}><Pencil className="size-4" />Sửa</button>
                    <button type="button" className={dangerClass} onClick={() => void onRun({ action: "archiveBuilding", id: building.id }, `Ngừng dùng ${building.name}?`)}><Trash2 className="size-4" />Ngừng dùng</button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!buildings.length ? <EmptyState title="Chưa có tòa nhà" description="Có nhiều cơ sở ở các địa chỉ khác nhau? Tạo tòa nhà rồi gán phòng vào từng tòa để lễ tân và báo cáo tách theo tòa." /> : null}
    </DataPanel>
  );
}

function BuildingModal({ building, onClose, onSaved }: { building: Building | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(building?.name || "");
  const [address, setAddress] = useState(building?.address || "");
  const [phone, setPhone] = useState(building?.phone || "");
  const [note, setNote] = useState(building?.note || "");
  const [sortOrder, setSortOrder] = useState(String(building?.sortOrder ?? 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    if (!name.trim()) return setError("Nhập tên tòa nhà.");
    setSaving(true);
    setError("");
    const failure = await postRooms({ action: "saveBuilding", id: building?.id || null, name: name.trim(), address: address.trim() || null, phone: phone.trim() || null, note: note.trim() || null, sortOrder: Math.max(0, Number(sortOrder) || 0) });
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={building ? `Sửa ${building.name}` : "Thêm tòa nhà"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Tên tòa nhà *" wide><input className={inputClass} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Homestay Đồi Thông" /></Field>
        <Field label="Địa chỉ" wide><input className={inputClass} value={address} maxLength={200} onChange={(event) => setAddress(event.target.value)} placeholder="Số nhà, đường, phường, tỉnh" /></Field>
        <Field label="Điện thoại quản lý"><input className={inputClass} value={phone} maxLength={30} inputMode="tel" onChange={(event) => setPhone(event.target.value)} /></Field>
        <Field label="Thứ tự hiển thị"><input className={inputClass} type="number" min={0} max={9999} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></Field>
        <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Giờ mở cổng, chỗ đỗ xe..." /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
