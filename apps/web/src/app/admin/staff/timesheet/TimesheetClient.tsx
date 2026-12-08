"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, LogIn, LogOut, Pencil } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatCard, StatusBadge } from "@/components/admin/ui";

type Row = {
  id: string;
  userName: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  shiftStart: string;
  shiftEnd: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  workedMinutes: number;
  note: string | null;
};

const STATUS: Record<string, { label: string; tone: "slate" | "emerald" | "amber" | "red" | "blue" }> = {
  SCHEDULED: { label: "Chưa chấm công", tone: "blue" },
  PRESENT: { label: "Đúng giờ", tone: "emerald" },
  LATE: { label: "Đi muộn", tone: "amber" },
  EARLY_LEAVE: { label: "Về sớm", tone: "amber" },
  LEAVE: { label: "Nghỉ có phép", tone: "slate" },
  ABSENT: { label: "Nghỉ không phép", tone: "red" },
};
const VN_OFFSET = 7 * 3_600_000;
const DAY_MS = 86_400_000;
const addDays = (iso: string, days: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
const clock = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + VN_OFFSET).toISOString().slice(11, 16) : "—");
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + VN_OFFSET).toISOString().slice(0, 16) : "");
const fromLocalInput = (value: string) => (value ? `${value}:00+07:00` : null);
const hours = (minutes: number) => (minutes ? `${Math.floor(minutes / 60)}g${String(minutes % 60).padStart(2, "0")}` : "—");

async function postAttendance(body: unknown) {
  const response = await fetch("/api/admin/staff/schedule", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return response.ok ? null : data.error || "Không thể chấm công.";
}

export function TimesheetClient({ date, today, rows, canWrite }: { date: string; today: string; rows: Row[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!term || row.userName.toLowerCase().includes(term) || row.shiftName.toLowerCase().includes(term)) && (!status || row.status === status));
  const count = (...values: string[]) => rows.filter((row) => values.includes(row.status)).length;

  async function quick(row: Row, action: "checkIn" | "checkOut") {
    if (busy) return;
    setBusy(row.id);
    setError("");
    const failure = await postAttendance({ action, id: row.id }).catch(() => "Mất kết nối, vui lòng thử lại.");
    setBusy(null);
    if (failure) setError(failure);
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Nhân viên / Chấm công" title="Chấm công" description="Chấm vào ca, ra ca theo lịch làm việc. Đi muộn hoặc về sớm quá 5 phút được đánh dấu tự động; có thể sửa tay khi cần." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Ca trong ngày" value={rows.length} />
        <StatCard label="Đã đi làm" value={count("PRESENT", "LATE", "EARLY_LEAVE")} tone="emerald" />
        <StatCard label="Đi muộn, về sớm" value={count("LATE", "EARLY_LEAVE")} tone="amber" />
        <StatCard label="Nghỉ" value={count("LEAVE", "ABSENT")} tone="red" />
      </div>
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} ca`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tìm kiếm nhân viên, ca" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}>
          <option value="">Tất cả</option>
          {Object.entries(STATUS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
        </SelectField>
        <div className="flex items-center gap-2">
          <Link aria-label="Ngày trước" href={`?date=${addDays(date, -1)}`} className="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronLeft className="size-4" /></Link>
          <input aria-label="Ngày chấm công" type="date" className={inputClass} value={date} max={addDays(today, 30)} onChange={(event) => event.target.value && router.push(`?date=${event.target.value}`)} />
          <Link aria-label="Ngày sau" href={`?date=${addDays(date, 1)}`} className="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronRight className="size-4" /></Link>
          {date !== today ? <Link href="?" className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold hover:bg-slate-50">Hôm nay</Link> : null}
        </div>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Nhân viên</th>
              <th className="px-4 py-3 font-semibold">Ca</th>
              <th className="px-4 py-3 font-semibold">Giờ vào</th>
              <th className="px-4 py-3 font-semibold">Giờ ra</th>
              <th className="px-4 py-3 text-right font-semibold">Giờ công</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong>{row.userName}</strong>{row.note ? <p className="text-xs text-slate-500">{row.note}</p> : null}</td>
                <td className="px-4 py-3">{row.shiftName}<p className="text-xs text-slate-500">{row.startTime} - {row.endTime}</p></td>
                <td className="px-4 py-3">{clock(row.checkIn)}</td>
                <td className="px-4 py-3">{clock(row.checkOut)}</td>
                <td className="px-4 py-3 text-right">{hours(row.workedMinutes)}</td>
                <td className="px-4 py-3"><StatusBadge tone={STATUS[row.status]?.tone || "slate"}>{STATUS[row.status]?.label || row.status}</StatusBadge></td>
                <td className="px-4 py-3">
                  {canWrite ? (
                    <div className="flex justify-end gap-2">
                      {!row.checkIn && row.status === "SCHEDULED" && date <= today ? <button type="button" disabled={busy === row.id} onClick={() => void quick(row, "checkIn")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 font-semibold text-emerald-700 hover:bg-emerald-50"><LogIn className="size-4" />Vào ca</button> : null}
                      {row.checkIn && !row.checkOut ? <button type="button" disabled={busy === row.id} onClick={() => void quick(row, "checkOut")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><LogOut className="size-4" />Ra ca</button> : null}
                      <button type="button" onClick={() => setEditing(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Không có ca nào trong ngày" description="Xếp ca cho nhân viên ở Nhân viên › Lịch làm việc." /> : null}
      </DataPanel>
      {editing ? <AttendanceModal row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function AttendanceModal({ row, onClose, onSaved }: { row: Row; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState(row.status === "SCHEDULED" ? "" : row.status);
  const [checkIn, setCheckIn] = useState(toLocalInput(row.checkIn) || toLocalInput(row.shiftStart));
  const [checkOut, setCheckOut] = useState(toLocalInput(row.checkOut) || (row.checkIn ? "" : toLocalInput(row.shiftEnd)));
  const [note, setNote] = useState(row.note || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const off = status === "LEAVE" || status === "ABSENT";

  async function save() {
    if (saving) return;
    if (!off && checkIn && checkOut && checkOut <= checkIn) return setError("Giờ ra phải sau giờ vào.");
    setSaving(true);
    setError("");
    const failure = await postAttendance({
      action: "attendance",
      id: row.id,
      status: status || null,
      checkIn: off ? null : fromLocalInput(checkIn),
      checkOut: off ? null : fromLocalInput(checkOut),
      note: note.trim() || null,
    }).catch(() => "Mất kết nối, vui lòng thử lại.");
    setSaving(false);
    if (failure) setError(failure);
    else onSaved();
  }

  return (
    <ModalShell title={`Chấm công ${row.userName}, ${row.shiftName} (${row.startTime} - ${row.endTime})`} onClose={onClose} width="max-w-xl" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Trạng thái" wide>
          <select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Tự động theo giờ vào, ra</option>
            {Object.entries(STATUS).filter(([value]) => value !== "SCHEDULED").map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
          </select>
        </Field>
        {!off ? (
          <>
            <Field label="Giờ vào"><input className={inputClass} type="datetime-local" value={checkIn} onChange={(event) => setCheckIn(event.target.value)} /></Field>
            <Field label="Giờ ra"><input className={inputClass} type="datetime-local" value={checkOut} onChange={(event) => setCheckOut(event.target.value)} /></Field>
          </>
        ) : null}
        <Field label="Ghi chú" wide><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></Field>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
