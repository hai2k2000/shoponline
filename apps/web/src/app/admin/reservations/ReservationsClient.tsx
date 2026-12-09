"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatCard, StatusBadge, type Tone } from "@/components/admin/ui";

type TableOption = { id: string; name: string; seats: number; area: string | null; busy: boolean };
type Row = {
  id: string;
  code: string;
  customerName: string;
  phone: string | null;
  customerId: string | null;
  guests: number;
  arriveAt: string;
  durationMin: number;
  note: string | null;
  status: string;
  cancelReason: string | null;
  tables: Array<{ id: string; name: string }>;
};

const STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: "Chờ xếp bàn", tone: "amber" },
  CONFIRMED: { label: "Đã xếp bàn", tone: "blue" },
  ARRIVED: { label: "Đã nhận bàn", tone: "emerald" },
  CANCELLED: { label: "Đã hủy", tone: "slate" },
  NO_SHOW: { label: "Khách không đến", tone: "red" },
};
const ACTIVE = ["PENDING", "CONFIRMED"];
const DAY_MS = 86_400_000;
const time = (iso: string) => new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
/** ISO instant -> "YYYY-MM-DDTHH:mm" in Vietnam time, for datetime-local inputs. */
const localInput = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const dateLabel = (date: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/reservations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string; tableId?: string };
    return response.ok ? { error: null, data } : { error: data.error || "Không thể lưu đặt bàn.", data };
  } catch {
    return { error: "Mất kết nối, vui lòng thử lại.", data: {} as { tableId?: string } };
  }
}

export function ReservationsClient({ rows, tables, date, today, upcoming, canWrite }: { rows: Row[]; tables: TableOption[]; date: string; today: string; upcoming: number; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("active");
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [arriving, setArriving] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (status === "active" ? ACTIVE.includes(row.status) : !status || row.status === status) && (!term || row.customerName.toLowerCase().includes(term) || (row.phone || "").includes(term) || row.code.toLowerCase().includes(term)));
  const activeRows = rows.filter((row) => ACTIVE.includes(row.status));

  function go(next: string) {
    router.push(`/admin/reservations?date=${next}`);
  }

  async function close(row: Row, action: "cancel" | "noShow") {
    const reason = action === "cancel" ? window.prompt(`Lý do hủy đặt bàn của ${row.customerName}?`, "Khách báo hủy") : "";
    if (reason === null) return;
    setBusy(true);
    setError("");
    const result = await post({ action, id: row.id, reason: reason || null });
    setBusy(false);
    if (result.error) setError(result.error);
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Bán hàng / Lễ tân"
        title="Đặt bàn"
        description="Ghi nhận khách đặt trước, xếp bàn, kiểm tra trùng giờ và nhận bàn khi khách đến. Hệ thống nhắc lễ tân 30 phút trước giờ hẹn."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Đặt bàn</Button> : null}
      />
      <section className="grid gap-4 md:grid-cols-4">
        <StatCard label="Đặt bàn trong ngày" value={rows.filter((row) => row.status !== "CANCELLED").length} tone="blue" hint={`${rows.filter((row) => row.status !== "CANCELLED").reduce((sum, row) => sum + row.guests, 0)} khách`} />
        <StatCard label="Chờ xếp bàn" value={rows.filter((row) => row.status === "PENDING").length} tone="amber" />
        <StatCard label="Đã nhận bàn" value={rows.filter((row) => row.status === "ARRIVED").length} tone="emerald" />
        <StatCard label="Sắp tới (mọi ngày)" value={upcoming} hint="Chưa đến giờ, chưa hủy" />
      </section>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} lượt đặt`}>
        <div className="grid gap-1 text-xs font-semibold text-slate-600">
          Ngày đến
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Ngày trước" onClick={() => go(shiftDate(date, -1))} className="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronLeft className="size-4" /></button>
            <input type="date" aria-label="Ngày đến" className={inputClass} value={date} onChange={(event) => event.target.value && go(event.target.value)} />
            <button type="button" aria-label="Ngày sau" onClick={() => go(shiftDate(date, 1))} className="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronRight className="size-4" /></button>
            {date !== today ? <button type="button" onClick={() => go(today)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold hover:bg-slate-50">Hôm nay</button> : null}
          </div>
        </div>
        <SearchField value={query} onChange={setQuery} placeholder="Tên khách, số điện thoại, mã đặt" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}>
          <option value="active">Chờ khách đến</option>
          {Object.entries(STATUS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
          <option value="">Tất cả</option>
        </SelectField>
      </FilterBar>
      <p className="text-sm font-semibold capitalize text-slate-600">{dateLabel(date)}</p>
      <DataPanel>
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Giờ đến</th>
              <th className="px-4 py-3 font-semibold">Khách hàng</th>
              <th className="px-4 py-3 text-right font-semibold">Số khách</th>
              <th className="px-4 py-3 font-semibold">Bàn</th>
              <th className="px-4 py-3 font-semibold">Ghi chú</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => {
              const item = STATUS[row.status] || STATUS.PENDING;
              const late = ACTIVE.includes(row.status) && Date.parse(row.arriveAt) < now;
              return (
                <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3"><strong className={late ? "text-red-600" : ""}>{time(row.arriveAt)}</strong><p className="text-xs text-slate-500">{row.code} · giữ {row.durationMin} phút</p></td>
                  <td className="px-4 py-3"><strong>{row.customerName}</strong><p className="text-xs text-slate-500">{row.phone}{row.customerId ? " · khách quen" : ""}</p></td>
                  <td className="px-4 py-3 text-right">{row.guests}</td>
                  <td className="px-4 py-3">{row.tables.length ? row.tables.map((table) => table.name).join(", ") : <span className="text-amber-700">Chưa xếp</span>}</td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">{row.note}{row.cancelReason ? <p className="text-xs text-red-600">{row.cancelReason}</p> : null}</td>
                  <td className="px-4 py-3"><StatusBadge tone={item.tone}>{item.label}</StatusBadge>{late ? <p className="mt-1 text-xs font-semibold text-red-600">Quá giờ hẹn</p> : null}</td>
                  <td className="px-4 py-3">
                    {canWrite && ACTIVE.includes(row.status) ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" disabled={busy} onClick={() => setArriving(row)} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-lg bg-teal-700 px-3 font-semibold text-white hover:bg-teal-800">Nhận bàn</button>
                        <button type="button" disabled={busy} onClick={() => setEditing(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
                        {late ? <button type="button" disabled={busy} onClick={() => void close(row, "noShow")} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50">Không đến</button> : null}
                        <button type="button" disabled={busy} onClick={() => void close(row, "cancel")} className="inline-flex min-h-9 items-center rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-600 hover:bg-red-50">Hủy</button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Không có lượt đặt bàn" description="Bấm Đặt bàn để ghi nhận khách đặt trước." /> : null}
      </DataPanel>
      {editing ? <ReservationModal row={editing === "new" ? null : editing} date={date} tables={tables} dayRows={activeRows} onClose={() => setEditing(null)} onSaved={(nextDate) => { setEditing(null); if (nextDate !== date) go(nextDate); else router.refresh(); }} /> : null}
      {arriving ? <ArriveModal row={arriving} tables={tables} onClose={() => setArriving(null)} onDone={() => { setArriving(null); router.push("/admin/pos/tables"); }} /> : null}
    </AdminPage>
  );
}

function TablePicker({ tables, selected, taken, onToggle }: { tables: TableOption[]; selected: string[]; taken: Map<string, string>; onToggle: (id: string) => void }) {
  const areas = [...new Set(tables.map((table) => table.area || "Khác"))];
  return (
    <div className="grid max-h-56 gap-3 overflow-y-auto rounded-lg border border-slate-200 p-3">
      {areas.map((area) => (
        <div key={area} className="grid gap-2">
          <span className="text-xs font-semibold text-slate-500">{area}</span>
          <div className="flex flex-wrap gap-2">
            {tables.filter((table) => (table.area || "Khác") === area).map((table) => {
              const active = selected.includes(table.id);
              const clash = taken.get(table.id);
              return (
                <button key={table.id} type="button" aria-pressed={active} title={clash ? `Đã có đặt bàn: ${clash}` : undefined} onClick={() => onToggle(table.id)} className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${active ? "border-blue-600 bg-blue-600 text-white" : clash ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                  {table.name} <span className="font-normal opacity-75">{table.seats} ghế</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {!tables.length ? <p className="text-sm text-slate-500">Chưa có phòng/bàn. Thêm ở Bán hàng › Phòng bàn.</p> : null}
    </div>
  );
}

function ReservationModal({ row, date, tables, dayRows, onClose, onSaved }: { row: Row | null; date: string; tables: TableOption[]; dayRows: Row[]; onClose: () => void; onSaved: (date: string) => void }) {
  const [customerName, setCustomerName] = useState(row?.customerName || "");
  const [phone, setPhone] = useState(row?.phone || "");
  const [guests, setGuests] = useState(String(row?.guests || 2));
  const [arriveAt, setArriveAt] = useState(row ? localInput(row.arriveAt) : `${date}T19:00`);
  const [durationMin, setDurationMin] = useState(String(row?.durationMin || 120));
  const [tableIds, setTableIds] = useState<string[]>(row?.tables.map((table) => table.id) || []);
  const [note, setNote] = useState(row?.note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = Date.parse(`${arriveAt}:00+07:00`);
  const end = start + (Number(durationMin) || 120) * 60_000;
  // Bàn đã có lượt đặt khác trùng giờ trong ngày đang xem (máy chủ kiểm tra lại đầy đủ).
  const taken = new Map<string, string>();
  for (const other of dayRows) {
    if (other.id === row?.id) continue;
    const otherStart = Date.parse(other.arriveAt);
    if (otherStart < end && otherStart + other.durationMin * 60_000 > start) for (const table of other.tables) taken.set(table.id, `${other.customerName} ${time(other.arriveAt)}`);
  }
  const seats = tables.filter((table) => tableIds.includes(table.id)).reduce((sum, table) => sum + table.seats, 0);

  async function save() {
    if (busy) return;
    if (!customerName.trim() || !phone.trim()) return setError("Nhập tên và số điện thoại khách.");
    if (!arriveAt || Number.isNaN(start)) return setError("Chọn giờ đến.");
    setBusy(true);
    setError("");
    const result = await post({ action: "save", id: row?.id || null, customerName: customerName.trim(), phone: phone.trim(), guests: Math.max(1, Math.floor(Number(guests) || 1)), arriveAt: `${arriveAt}:00+07:00`, durationMin: Math.max(15, Math.floor(Number(durationMin) || 120)), tableIds, note: note.trim() || null });
    setBusy(false);
    if (result.error) setError(result.error);
    else onSaved(arriveAt.slice(0, 10));
  }

  return (
    <ModalShell title={row ? `Sửa đặt bàn ${row.code}` : "Đặt bàn"} onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <Field label="Tên khách *"><input className={inputClass} value={customerName} maxLength={120} onChange={(event) => setCustomerName(event.target.value)} /></Field>
        <Field label="Số điện thoại *"><input className={inputClass} inputMode="tel" value={phone} maxLength={20} onChange={(event) => setPhone(event.target.value)} /></Field>
        <Field label="Giờ đến *"><input type="datetime-local" className={`${inputClass} w-full min-w-0`} value={arriveAt} onChange={(event) => setArriveAt(event.target.value)} /></Field>
        <div className="grid min-w-0 grid-cols-2 gap-3">
          <Field label="Số khách *"><input className={`${inputClass} w-full min-w-0`} inputMode="numeric" value={guests} onChange={(event) => setGuests(event.target.value)} /></Field>
          <Field label="Giữ bàn (phút)"><input className={`${inputClass} w-full min-w-0`} inputMode="numeric" value={durationMin} onChange={(event) => setDurationMin(event.target.value)} /></Field>
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <span className="flex items-center gap-2 font-semibold"><CalendarClock className="size-4" />Xếp bàn <span className="font-normal text-slate-500">(để trống = chờ xếp bàn{tableIds.length ? `; đã chọn ${seats} ghế cho ${guests} khách` : ""})</span></span>
          <TablePicker tables={tables} selected={tableIds} taken={taken} onToggle={(id) => setTableIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))} />
        </div>
        <Field label="Ghi chú" wide><input className={`${inputClass} w-full`} value={note} maxLength={300} placeholder="Sinh nhật, cần ghế trẻ em..." onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700 sm:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function ArriveModal({ row, tables, onClose, onDone }: { row: Row; tables: TableOption[]; onClose: () => void; onDone: () => void }) {
  const [tableId, setTableId] = useState(row.tables.find((table) => !tables.find((item) => item.id === table.id)?.busy)?.id || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function arrive() {
    if (busy || !tableId) return;
    setBusy(true);
    setError("");
    const result = await post({ action: "arrive", id: row.id, tableId });
    setBusy(false);
    if (result.error) setError(result.error);
    else onDone();
  }

  return (
    <ModalShell title={`Nhận bàn: ${row.customerName}`} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy || !tableId} onClick={() => void arrive()}>{busy ? "Đang nhận bàn..." : "Nhận bàn và gọi món"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <p>{row.guests} khách · hẹn {time(row.arriveAt)}{row.note ? ` · ${row.note}` : ""}</p>
        <label className="grid gap-1 font-semibold">Bàn
          <select className={inputClass} value={tableId} onChange={(event) => setTableId(event.target.value)}>
            <option value="">Chọn bàn</option>
            {tables.map((table) => <option key={table.id} value={table.id} disabled={table.busy}>{table.name} ({table.seats} ghế){table.busy ? " · đang có khách" : row.tables.some((item) => item.id === table.id) ? " · đã xếp" : ""}</option>)}
          </select>
        </label>
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
