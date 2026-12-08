"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, Plus, Printer, QrCode, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Area = { id: string; name: string; sortOrder: number };
type Table = { id: string; name: string; areaId: string | null; seats: number; sortOrder: number; note: string | null; qrToken: string | null; busy: boolean };

async function postTables(body: unknown) {
  const response = await fetch("/api/admin/tables", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể lưu phòng bàn.";
}

export function TablesClient({ areas, tables, branchName, canWrite, qrEnabled, storeName }: { areas: Area[]; tables: Table[]; branchName: string | null; canWrite: boolean; qrEnabled: boolean; storeName: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [editing, setEditing] = useState<Table | "new" | null>(null);
  const [managingAreas, setManagingAreas] = useState(false);
  const [error, setError] = useState("");
  const [qrTable, setQrTable] = useState<Table | null>(null);
  const areaName = new Map(areas.map((area) => [area.id, area.name]));
  const term = query.trim().toLowerCase();
  const filtered = tables.filter((table) => (!term || table.name.toLowerCase().includes(term) || (table.note || "").toLowerCase().includes(term)) && (!areaFilter || (areaFilter === "none" ? !table.areaId : table.areaId === areaFilter)));

  async function archive(table: Table) {
    if (!confirm(`Ngừng dùng ${table.name}? Bàn sẽ không còn hiện ở màn hình thu ngân.`)) return;
    setError("");
    const failure = await postTables({ action: "archiveTable", id: table.id });
    if (failure) setError(failure);
    else router.refresh();
  }

  async function toggleQr() {
    const next = !qrEnabled;
    if (!confirm(next ? "Bật gọi món qua QR? Khách quét mã dán trên bàn sẽ tự gửi món, nhân viên xác nhận rồi báo bếp." : "Tắt gọi món qua QR? Mọi mã QR tạm thời không dùng được.")) return;
    setError("");
    const failure = await postTables({ action: "setQrOrdering", enabled: next });
    if (failure) setError(failure);
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Bán hàng / Phòng bàn"
        title="Phòng bàn"
        description={`Danh sách phòng, bàn phục vụ tại chỗ${branchName ? ` của ${branchName}` : ""}, chia theo khu vực. Dùng ở màn hình Thu ngân phòng bàn.`}
        action={canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setManagingAreas(true)}><Settings2 className="mr-2 size-4" />Khu vực</Button>
            <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Thêm phòng/bàn</Button>
          </div>
        ) : null}
      />
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <div className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm ${qrEnabled ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700"}`}>
        <QrCode className="size-5 shrink-0" aria-hidden />
        <p className="flex-1"><strong>Gọi món qua QR: {qrEnabled ? "đang bật" : "đang tắt"}.</strong> Khách quét mã QR dán trên bàn để xem thực đơn và tự gửi món; nhân viên xác nhận ở Thu ngân phòng bàn rồi báo bếp.</p>
        {canWrite ? <Button variant="outline" onClick={() => void toggleQr()}>{qrEnabled ? "Tắt" : "Bật"} gọi món qua QR</Button> : null}
      </div>
      <FilterBar resultText={`${filtered.length} / ${tables.length} phòng/bàn`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên phòng/bàn, ghi chú" />
        <SelectField label="Khu vực" value={areaFilter} onChange={setAreaFilter}>
          <option value="">Tất cả</option>
          {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
          <option value="none">Chưa có khu vực</option>
        </SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Tên phòng/bàn</th>
              <th className="px-4 py-3 font-semibold">Khu vực</th>
              <th className="px-4 py-3 text-right font-semibold">Số ghế</th>
              <th className="px-4 py-3 text-right font-semibold">Thứ tự</th>
              <th className="px-4 py-3 font-semibold">Tình trạng</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((table) => (
              <tr key={table.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong>{table.name}</strong>{table.note ? <p className="text-xs text-slate-500">{table.note}</p> : null}</td>
                <td className="px-4 py-3">{(table.areaId && areaName.get(table.areaId)) || "—"}</td>
                <td className="px-4 py-3 text-right">{table.seats}</td>
                <td className="px-4 py-3 text-right">{table.sortOrder}</td>
                <td className="px-4 py-3">{table.busy ? <StatusBadge tone="blue">Đang có khách</StatusBadge> : <StatusBadge tone="emerald">Trống</StatusBadge>}</td>
                <td className="px-4 py-3">
                  {canWrite ? (
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setQrTable(table)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><QrCode className="size-4" />Mã QR</button>
                      <button type="button" onClick={() => setEditing(table)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
                      <button type="button" onClick={() => void archive(table)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Ngừng dùng</button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có phòng/bàn" description="Tạo khu vực (Tầng 1, Sân vườn...) rồi thêm phòng, bàn để bán hàng tại chỗ." /> : null}
      </DataPanel>
      {editing ? <TableModal table={editing === "new" ? null : editing} areas={areas} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
      {qrTable ? <QrModal table={qrTable} storeName={storeName} qrEnabled={qrEnabled} onClose={() => setQrTable(null)} onRotated={(token) => { setQrTable({ ...qrTable, qrToken: token }); router.refresh(); }} /> : null}
      {managingAreas ? <AreasModal areas={areas} onClose={() => setManagingAreas(false)} onChanged={() => router.refresh()} /> : null}
    </AdminPage>
  );
}

function TableModal({ table, areas, onClose, onSaved }: { table: Table | null; areas: Area[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(table?.name || "");
  const [areaId, setAreaId] = useState(table?.areaId || areas[0]?.id || "");
  const [seats, setSeats] = useState(String(table?.seats ?? 4));
  const [sortOrder, setSortOrder] = useState(String(table?.sortOrder ?? 0));
  const [note, setNote] = useState(table?.note || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    if (!name.trim()) return setError("Nhập tên phòng/bàn.");
    setSaving(true);
    setError("");
    const failure = await postTables({ action: "saveTable", id: table?.id || null, name: name.trim(), areaId: areaId || null, seats: Math.max(1, Number(seats) || 1), sortOrder: Math.max(0, Number(sortOrder) || 0), note: note.trim() || null }).catch(() => "Mất kết nối, vui lòng thử lại.");
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={table ? `Sửa ${table.name}` : "Thêm phòng/bàn"} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Tên phòng/bàn *"><input className={inputClass} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="Bàn 1" /></Field>
        <Field label="Khu vực">
          <select className={inputClass} value={areaId} onChange={(event) => setAreaId(event.target.value)}>
            <option value="">Chưa có khu vực</option>
            {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
          </select>
        </Field>
        <Field label="Số ghế"><input className={inputClass} type="number" min={1} max={200} value={seats} onChange={(event) => setSeats(event.target.value)} /></Field>
        <Field label="Thứ tự hiển thị"><input className={inputClass} type="number" min={0} max={9999} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></Field>
        <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function AreasModal({ areas, onClose, onChanged }: { areas: Area[]; onClose: () => void; onChanged: () => void }) {
  const [editing, setEditing] = useState<{ id: string | null; name: string; sortOrder: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!editing || saving) return;
    if (!editing.name.trim()) return setError("Nhập tên khu vực.");
    setSaving(true);
    setError("");
    const failure = await postTables({ action: "saveArea", id: editing.id, name: editing.name.trim(), sortOrder: Math.max(0, Number(editing.sortOrder) || 0) });
    setSaving(false);
    if (failure) setError(failure);
    else {
      setEditing(null);
      onChanged();
    }
  }

  async function archive(area: Area) {
    if (!confirm(`Ngừng dùng khu vực ${area.name}?`)) return;
    setError("");
    const failure = await postTables({ action: "archiveArea", id: area.id });
    if (failure) setError(failure);
    else onChanged();
  }

  return (
    <ModalShell title="Khu vực" onClose={onClose} width="max-w-xl" footer={<Button variant="outline" onClick={onClose}>Đóng</Button>}>
      <div className="grid gap-3 text-sm">
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {areas.map((area) => (
            <li key={area.id} className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 font-semibold">{area.name}</span>
              <button type="button" onClick={() => setEditing({ id: area.id, name: area.name, sortOrder: String(area.sortOrder) })} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
              <button type="button" onClick={() => void archive(area)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Ngừng dùng</button>
            </li>
          ))}
          {!areas.length ? <li className="px-3 py-4 text-center text-slate-500">Chưa có khu vực.</li> : null}
        </ul>
        {editing ? (
          <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-[1fr_7rem_auto] md:items-end">
            <Field label="Tên khu vực"><input className={inputClass} value={editing.name} maxLength={60} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="Tầng 1" /></Field>
            <Field label="Thứ tự"><input className={inputClass} type="number" min={0} value={editing.sortOrder} onChange={(event) => setEditing({ ...editing, sortOrder: event.target.value })} /></Field>
            <div className="flex gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>Lưu</Button></div>
          </div>
        ) : <div><Button variant="outline" onClick={() => setEditing({ id: null, name: "", sortOrder: String(areas.length) })}><Plus className="mr-2 size-4" />Thêm khu vực</Button></div>}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function QrModal({ table, storeName, qrEnabled, onClose, onRotated }: { table: Table; storeName: string; qrEnabled: boolean; onClose: () => void; onRotated: (token: string) => void }) {
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The modal only opens after a click, so it never renders on the server.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const url = table.qrToken && origin ? `${origin}/order/${table.qrToken}` : "";

  useEffect(() => {
    if (!url) return;
    let alive = true;
    void import("qrcode").then((QRCode) => QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: "M" })).then((data) => {
      if (alive) setImage(data);
    });
    return () => {
      alive = false;
    };
  }, [url]);

  async function rotate() {
    if (busy || !confirm(`Tạo mã QR mới cho ${table.name}? Mã đang dán trên bàn sẽ không dùng được nữa.`)) return;
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/tables", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "rotateQr", id: table.id }) }).catch(() => null);
    const data = (await response?.json().catch(() => ({}))) as { error?: string; qrToken?: string } | undefined;
    setBusy(false);
    if (!response?.ok || !data?.qrToken) setError(data?.error || "Không thể tạo mã mới.");
    else onRotated(data.qrToken);
  }

  return (
    <ModalShell
      title={`Mã QR gọi món ${table.name}`}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={() => void rotate()} disabled={busy}><RefreshCw className="mr-2 size-4" />{table.qrToken ? "Tạo mã mới" : "Tạo mã"}</Button>
          {image ? <a href={image} download={`qr-${table.name}.png`} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50"><Download className="mr-2 size-4" />Tải ảnh</a> : null}
          {image ? <Button onClick={() => window.print()}><Printer className="mr-2 size-4" />In</Button> : null}
        </>
      }
    >
      <style>{`@media print { body * { visibility: hidden; } #table-qr, #table-qr * { visibility: visible; } #table-qr { position: absolute; left: 0; top: 0; width: 80mm; } }`}</style>
      <div id="table-qr" className="grid justify-items-center gap-2 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{storeName}</p>
        <p className="text-2xl font-bold">{table.name}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
        {image ? <img src={image} alt={`Mã QR gọi món ${table.name}`} className="size-64" /> : <div className="grid size-64 place-items-center rounded bg-slate-100 text-sm text-slate-500">{table.qrToken ? "Đang tạo mã..." : "Bàn chưa có mã QR"}</div>}
        <p className="text-sm">Quét mã để xem thực đơn và gọi món</p>
      </div>
      {url ? <p className="mt-3 break-all rounded bg-slate-50 px-3 py-2 text-xs text-slate-500">{url}</p> : null}
      {!qrEnabled ? <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Gọi món qua QR đang tắt. Bật ở đầu trang để khách dùng được mã này.</p> : null}
      {error ? <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p> : null}
    </ModalShell>
  );
}
