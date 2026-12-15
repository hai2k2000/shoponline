"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, History, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { RoomDetailModal } from "@/components/admin/RoomDetailModal";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, Pagination, SearchField, SelectField, StatCard, StatusBadge } from "@/components/admin/ui";

type Condition = "GOOD" | "BROKEN" | "REPAIRING";
type Repair = { id: string; description: string; vendor: string | null; cost: number; fixed: boolean; createdAt: string };
type Asset = { id: string; code: string; name: string; group: string; roomId: string | null; buildingId: string | null; quantity: number; value: number; purchaseDate: string | null; condition: Condition; note: string | null; repairs: Repair[] };
type Building = { id: string; name: string };
type Room = { id: string; name: string; buildingId: string | null };

const PAGE_SIZE = 50;
const GROUPS = ["Nội thất", "Điện lạnh", "Điện tử", "Thiết bị vệ sinh", "Đồ vải", "Thiết bị bếp", "Ngoại thất"];
const CONDITION: Record<Condition, { label: string; tone: "emerald" | "red" | "amber" }> = { GOOD: { label: "Tốt", tone: "emerald" }, BROKEN: { label: "Hỏng", tone: "red" }, REPAIRING: { label: "Đang sửa", tone: "amber" } };
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const actionClass = "inline-flex min-h-9 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50";
const iconClass = "inline-flex size-9 items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50";

async function postAssets(body: unknown, url = "/api/admin/room-assets") {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return "Mất kết nối, vui lòng thử lại.";
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể lưu tài sản.";
}

export function AssetsClient({ assets, buildings, rooms, canWrite, canReport, initialRoomId }: { assets: Asset[]; buildings: Building[]; rooms: Room[]; canWrite: boolean; canReport: boolean; initialRoomId: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  // Mở từ trang Phòng (?room=): lọc sẵn đúng phòng và tòa của phòng đó.
  const initialRoom = rooms.find((room) => room.id === initialRoomId);
  const [building, setBuilding] = useState(initialRoom?.buildingId || "");
  const [place, setPlace] = useState(initialRoom?.id || "");
  const [group, setGroup] = useState("");
  const [condition, setCondition] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Asset | "new" | null>(null);
  const [reporting, setReporting] = useState<Asset | null>(null);
  const [repairing, setRepairing] = useState<Asset | null>(null);
  const [history, setHistory] = useState<Asset | null>(null);
  const [viewingRoom, setViewingRoom] = useState<string | null>(null);
  const [error, setError] = useState("");
  const buildingName = new Map(buildings.map((item) => [item.id, item.name]));
  const roomName = new Map(rooms.map((item) => [item.id, item.name]));
  const placeLabel = (asset: Asset) => [asset.buildingId ? buildingName.get(asset.buildingId) : null, asset.roomId ? roomName.get(asset.roomId) || "Phòng đã ngừng" : "Khu chung"].filter(Boolean).join(" · ");
  const groups = [...new Set([...assets.map((asset) => asset.group)])].sort((a, b) => a.localeCompare(b, "vi"));
  const term = query.trim().toLowerCase();
  const rows = assets.filter((asset) =>
    (!term || [asset.code, asset.name, asset.group, asset.note, placeLabel(asset)].some((value) => (value || "").toLowerCase().includes(term)))
    && (!building || asset.buildingId === building)
    && (!place || (place === "common" ? !asset.roomId : asset.roomId === place))
    && (!group || asset.group === group)
    && (!condition || asset.condition === condition));
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = rows.slice((Math.min(page, pageCount) - 1) * PAGE_SIZE, Math.min(page, pageCount) * PAGE_SIZE);
  const count = (value: Condition) => assets.filter((asset) => asset.condition === value).length;
  const filter = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1); };

  async function archive(asset: Asset) {
    if (!confirm(`Ngừng theo dõi ${asset.code} ${asset.name}? Lịch sử sửa chữa vẫn giữ trong nhật ký và chi phí.`)) return;
    setError("");
    const failure = await postAssets({ action: "archive", id: asset.id });
    if (failure) setError(failure);
    else router.refresh();
  }
  const done = () => { setEditing(null); setReporting(null); setRepairing(null); router.refresh(); };

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Bán hàng / Tài sản"
        title="Tài sản"
        description="Tài sản trong từng phòng và khu chung của tòa nhà. Báo hỏng, ghi sửa chữa; chi phí sửa tự vào Chi phí."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Thêm tài sản</Button> : null}
      />
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tài sản đang theo dõi" value={money(assets.reduce((sum, asset) => sum + asset.quantity, 0))} hint={`${assets.length} mã tài sản`} />
        <StatCard label="Tổng giá trị" value={money(assets.reduce((sum, asset) => sum + asset.value, 0))} tone="blue" />
        <StatCard label="Đang hỏng" value={count("BROKEN")} hint="Chờ sửa" tone="red" />
        <StatCard label="Đang sửa" value={count("REPAIRING")} tone="amber" />
      </section>
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${rows.length} / ${assets.length} tài sản`}>
        <SearchField value={query} onChange={filter(setQuery)} placeholder="Mã, tên, nhóm, vị trí" />
        {buildings.length ? (
          <SelectField label="Tòa nhà" value={building} onChange={(value) => { filter(setBuilding)(value); setPlace(""); }}>
            <option value="">Tất cả</option>
            {buildings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </SelectField>
        ) : null}
        <SelectField label="Vị trí" value={place} onChange={filter(setPlace)}>
          <option value="">Tất cả</option>
          <option value="common">Khu chung</option>
          {rooms.filter((room) => !building || room.buildingId === building).map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
        </SelectField>
        <SelectField label="Nhóm" value={group} onChange={filter(setGroup)}>
          <option value="">Tất cả</option>
          {groups.map((value) => <option key={value} value={value}>{value}</option>)}
        </SelectField>
        <SelectField label="Tình trạng" value={condition} onChange={filter(setCondition)}>
          <option value="">Tất cả</option>
          {(Object.keys(CONDITION) as Condition[]).map((key) => <option key={key} value={key}>{CONDITION[key].label}</option>)}
        </SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[1180px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã</th>
              <th className="px-4 py-3 font-semibold">Tài sản</th>
              <th className="px-4 py-3 font-semibold">Vị trí</th>
              <th className="px-4 py-3 text-right font-semibold">SL</th>
              <th className="px-4 py-3 text-right font-semibold">Giá trị</th>
              <th className="px-4 py-3 font-semibold">Ngày mua</th>
              <th className="px-4 py-3 font-semibold">Tình trạng</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((asset) => (
              <tr key={asset.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                <td className="whitespace-nowrap px-4 py-3">{asset.code}</td>
                <td className="min-w-52 px-4 py-3"><strong>{asset.name}</strong><p className="text-xs text-slate-500">{asset.group}{asset.note ? ` · ${asset.note}` : ""}</p></td>
                <td className="min-w-40 px-4 py-3">{asset.roomId && roomName.has(asset.roomId) ? <button type="button" className="cursor-pointer text-left font-semibold text-teal-700 hover:underline" onClick={() => setViewingRoom(asset.roomId)}>{placeLabel(asset)}</button> : placeLabel(asset)}</td>
                <td className="px-4 py-3 text-right">{asset.quantity}</td>
                <td className="px-4 py-3 text-right">{money(asset.value)}</td>
                <td className="whitespace-nowrap px-4 py-3">{asset.purchaseDate ? day(asset.purchaseDate) : "—"}</td>
                <td className="px-4 py-3"><StatusBadge tone={CONDITION[asset.condition].tone}>{CONDITION[asset.condition].label}</StatusBadge>{asset.repairs.length ? <p className="mt-1 text-xs text-slate-500">{asset.repairs.length} lần sửa</p> : null}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    {canReport && asset.condition === "GOOD" ? <button type="button" className={actionClass} onClick={() => setReporting(asset)}><AlertTriangle className="size-4" />Báo hỏng</button> : null}
                    {canWrite ? <button type="button" className={actionClass} onClick={() => setRepairing(asset)}><Wrench className="size-4" />Sửa chữa</button> : null}
                    {asset.repairs.length ? <button type="button" className={iconClass} title="Lịch sử sửa chữa" aria-label={`Lịch sử sửa chữa ${asset.code}`} onClick={() => setHistory(asset)}><History className="size-4" /></button> : null}
                    {canWrite ? <button type="button" className={iconClass} title="Sửa thông tin" aria-label={`Sửa ${asset.code}`} onClick={() => setEditing(asset)}><Pencil className="size-4" /></button> : null}
                    {canWrite ? <button type="button" className={`${iconClass} border-red-200 text-red-700 hover:bg-red-50`} title="Ngừng theo dõi" aria-label={`Ngừng theo dõi ${asset.code}`} onClick={() => void archive(asset)}><Trash2 className="size-4" /></button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length ? <EmptyState title={assets.length ? "Không có tài sản khớp bộ lọc" : "Chưa có tài sản"} description={assets.length ? "Đổi từ khóa hoặc bộ lọc." : "Thêm tài sản cho từng phòng (điều hòa, TV, giường...) hoặc khu chung của tòa (máy giặt, bình nóng lạnh tổng...)."} /> : null}
        {pageCount > 1 ? <Pagination page={Math.min(page, pageCount)} pageCount={pageCount} onPageChange={setPage} /> : null}
      </DataPanel>
      {editing ? <AssetModal asset={editing === "new" ? null : editing} defaultRoomId={place === "common" ? "" : place} buildings={buildings} rooms={rooms} groups={[...new Set([...GROUPS, ...groups])]} onClose={() => setEditing(null)} onSaved={done} /> : null}
      {reporting ? <ReportModal asset={reporting} place={placeLabel(reporting)} onClose={() => setReporting(null)} onSaved={done} /> : null}
      {repairing ? <RepairModal asset={repairing} place={placeLabel(repairing)} onClose={() => setRepairing(null)} onSaved={done} /> : null}
      {history ? <HistoryModal asset={history} place={placeLabel(history)} onClose={() => setHistory(null)} /> : null}
      {viewingRoom ? <RoomDetailModal roomId={viewingRoom} title={roomName.get(viewingRoom) || "Phòng"} onClose={() => setViewingRoom(null)} /> : null}
    </AdminPage>
  );
}

function useSubmit(onSaved: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(body: unknown, url?: string) {
    if (saving) return;
    setSaving(true);
    setError("");
    const failure = await postAssets(body, url);
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }
  return { saving, error, setError, submit };
}

const footer = (saving: boolean, onClose: () => void, onSave: () => void, label = "Lưu") => <><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={onSave} disabled={saving}>{saving ? "Đang lưu..." : label}</Button></>;
const errorLine = (error: string) => (error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null);

function AssetModal({ asset, defaultRoomId, buildings, rooms, groups, onClose, onSaved }: { asset: Asset | null; defaultRoomId: string; buildings: Building[]; rooms: Room[]; groups: string[]; onClose: () => void; onSaved: () => void }) {
  const defaultRoom = rooms.find((room) => room.id === defaultRoomId);
  const [code, setCode] = useState(asset?.code || "");
  const [name, setName] = useState(asset?.name || "");
  const [group, setGroup] = useState(asset?.group || "");
  const [building, setBuilding] = useState(asset?.buildingId || defaultRoom?.buildingId || buildings[0]?.id || "");
  const [roomId, setRoomId] = useState(asset ? asset.roomId || "" : defaultRoom ? defaultRoom.id : rooms.find((room) => !buildings.length || room.buildingId === (buildings[0]?.id || null))?.id || "");
  const [quantity, setQuantity] = useState(String(asset?.quantity ?? 1));
  const [value, setValue] = useState(String(asset?.value ?? 0));
  const [purchaseDate, setPurchaseDate] = useState(asset?.purchaseDate || "");
  const [note, setNote] = useState(asset?.note || "");
  const { saving, error, setError, submit } = useSubmit(onSaved);
  const roomChoices = buildings.length ? rooms.filter((room) => room.buildingId === (building || null)) : rooms;

  function save() {
    if (!name.trim() || !group.trim()) return setError("Nhập tên và nhóm tài sản.");
    if (!roomId && !building) return setError("Chọn phòng, hoặc tòa nhà nếu tài sản ở khu chung.");
    void submit({ action: "save", id: asset?.id || null, code: code.trim() || null, name: name.trim(), group: group.trim(), roomId: roomId || null, buildingId: building || null, quantity: Math.max(1, Math.round(Number(quantity) || 1)), value: Math.max(0, Number(value) || 0), purchaseDate: purchaseDate || null, note: note.trim() || null });
  }

  return (
    <ModalShell title={asset ? `Sửa ${asset.code} ${asset.name}` : "Thêm tài sản"} onClose={onClose} width="max-w-2xl" footer={footer(saving, onClose, save)}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Tên tài sản *"><input className={inputClass} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Điều hòa Daikin 12000BTU" /></Field>
        <Field label="Mã tài sản"><input className={inputClass} value={code} maxLength={30} onChange={(event) => setCode(event.target.value)} placeholder="Bỏ trống để tự tạo (TS0001)" /></Field>
        <Field label="Nhóm *">
          <input className={inputClass} value={group} maxLength={60} list="asset-groups" onChange={(event) => setGroup(event.target.value)} placeholder="Điện lạnh" />
          <datalist id="asset-groups">{groups.map((value) => <option key={value} value={value} />)}</datalist>
        </Field>
        {buildings.length ? (
          <Field label="Tòa nhà">
            <select className={inputClass} value={building} onChange={(event) => { setBuilding(event.target.value); setRoomId(""); }}>
              {buildings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              {rooms.some((room) => !room.buildingId) ? <option value="">Phòng chưa gán tòa</option> : null}
            </select>
          </Field>
        ) : null}
        <Field label="Vị trí *">
          <select className={inputClass} value={roomId} onChange={(event) => setRoomId(event.target.value)}>
            {building ? <option value="">Khu chung của tòa</option> : <option value="">Chọn phòng</option>}
            {roomChoices.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </Field>
        <Field label="Số lượng"><input className={inputClass} type="number" min={1} value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
        <Field label="Tổng giá trị (đ)"><input className={inputClass} type="number" min={0} value={value} onChange={(event) => setValue(event.target.value)} /></Field>
        <Field label="Ngày mua"><input className={inputClass} type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></Field>
        <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Bảo hành đến, số serial..." /></Field>
        {errorLine(error)}
      </div>
    </ModalShell>
  );
}

function ReportModal({ asset, place, onClose, onSaved }: { asset: Asset; place: string; onClose: () => void; onSaved: () => void }) {
  const [note, setNote] = useState("");
  const { saving, error, submit } = useSubmit(onSaved);
  return (
    <ModalShell title={`Báo hỏng ${asset.name}`} onClose={onClose} width="max-w-lg" footer={footer(saving, onClose, () => void submit({ id: asset.id, note: note.trim() || null }, "/api/admin/room-assets/report"), "Báo hỏng")}>
      <div className="grid gap-3 text-sm">
        <p className="text-slate-600">{asset.code} · {place}</p>
        <Field label="Tình trạng hỏng"><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Không lạnh, chảy nước..." /></Field>
        {errorLine(error)}
      </div>
    </ModalShell>
  );
}

function RepairModal({ asset, place, onClose, onSaved }: { asset: Asset; place: string; onClose: () => void; onSaved: () => void }) {
  const [description, setDescription] = useState("");
  const [vendor, setVendor] = useState("");
  const [cost, setCost] = useState("");
  const [fixed, setFixed] = useState(true);
  const { saving, error, setError, submit } = useSubmit(onSaved);
  function save() {
    if (!description.trim()) return setError("Nhập nội dung sửa chữa.");
    void submit({ action: "repair", id: asset.id, description: description.trim(), vendor: vendor.trim() || null, cost: Math.max(0, Number(cost) || 0), fixed });
  }
  return (
    <ModalShell title={`Sửa chữa ${asset.name}`} onClose={onClose} width="max-w-lg" footer={footer(saving, onClose, save)}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <p className="text-slate-600 md:col-span-2">{asset.code} · {place} · đang <strong>{CONDITION[asset.condition].label.toLowerCase()}</strong></p>
        <Field label="Nội dung sửa chữa *" wide><input className={inputClass} value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} placeholder="Nạp gas, thay tụ" /></Field>
        <Field label="Thợ / đơn vị sửa"><input className={inputClass} value={vendor} maxLength={120} onChange={(event) => setVendor(event.target.value)} /></Field>
        <Field label="Chi phí (đ)"><input className={inputClass} type="number" min={0} value={cost} onChange={(event) => setCost(event.target.value)} placeholder="0" /></Field>
        <label className="flex items-center gap-2 md:col-span-2"><input type="checkbox" checked={fixed} onChange={(event) => setFixed(event.target.checked)} />Đã sửa xong (tài sản về Tốt; bỏ chọn nếu còn đang sửa)</label>
        <p className="text-xs text-slate-500 md:col-span-2">Chi phí lớn hơn 0 tự tạo một khoản Chi phí nhóm &quot;Sửa chữa tài sản&quot;.</p>
        {errorLine(error)}
      </div>
    </ModalShell>
  );
}

function HistoryModal({ asset, place, onClose }: { asset: Asset; place: string; onClose: () => void }) {
  return (
    <ModalShell title={`Lịch sử sửa chữa ${asset.name}`} onClose={onClose} width="max-w-2xl" footer={<Button variant="outline" onClick={onClose}>Đóng</Button>}>
      <p className="mb-3 text-sm text-slate-600">{asset.code} · {place} · tổng chi phí {money(asset.repairs.reduce((sum, repair) => sum + repair.cost, 0))} đ</p>
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2">Ngày</th><th className="px-3 py-2">Nội dung</th><th className="px-3 py-2 text-right">Chi phí</th><th className="px-3 py-2">Kết quả</th></tr></thead>
        <tbody>
          {asset.repairs.map((repair) => (
            <tr key={repair.id} className="border-t border-slate-100 align-top">
              <td className="whitespace-nowrap px-3 py-2">{day(new Date(Date.parse(repair.createdAt) + 7 * 3_600_000).toISOString())}</td>
              <td className="px-3 py-2">{repair.description}{repair.vendor ? <p className="text-xs text-slate-500">{repair.vendor}</p> : null}</td>
              <td className="px-3 py-2 text-right">{money(repair.cost)}</td>
              <td className="px-3 py-2">{repair.fixed ? <StatusBadge tone="emerald">Đã xong</StatusBadge> : <StatusBadge tone="amber">Chưa xong</StatusBadge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ModalShell>
  );
}
