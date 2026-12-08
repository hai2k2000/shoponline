"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Copy, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField } from "@/components/admin/ui";

type Staff = { id: string; name: string; role: string };
type Shift = { id: string; name: string; startTime: string; endTime: string };
type ScheduleRow = { id: string; userId: string; workShiftId: string; date: string; status: string; shiftName: string; startTime: string; endTime: string };

const WEEKDAYS = ["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy", "Chủ nhật"];
const DAY_MS = 86_400_000;
const addDays = (iso: string, days: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
const dayText = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const STATUS_STYLE: Record<string, string> = {
  SCHEDULED: "border-sky-200 bg-sky-50 text-sky-800",
  PRESENT: "border-emerald-200 bg-emerald-50 text-emerald-800",
  LATE: "border-amber-200 bg-amber-50 text-amber-800",
  EARLY_LEAVE: "border-amber-200 bg-amber-50 text-amber-800",
  LEAVE: "border-slate-200 bg-slate-100 text-slate-600",
  ABSENT: "border-red-200 bg-red-50 text-red-700",
};

export async function postSchedule(body: unknown) {
  const response = await fetch("/api/admin/staff/schedule", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string; created?: number };
  return response.ok ? { error: null, data } : { error: data.error || "Không thể lưu lịch làm việc.", data };
}

export function ScheduleClient({ week, today, branchId, branchName, staff, shifts, schedules, canWrite }: {
  week: string;
  today: string;
  branchId: string | null;
  branchName: string | null;
  staff: Staff[];
  shifts: Shift[];
  schedules: ScheduleRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [cell, setCell] = useState<{ staff: Staff; date: string } | null>(null);
  const [managing, setManaging] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const term = query.trim().toLowerCase();
  const visible = staff.filter((person) => !term || person.name.toLowerCase().includes(term));
  const cellRows = (userId: string, date: string) => schedules.filter((row) => row.userId === userId && row.date === date).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const total = schedules.length;

  async function copyPreviousWeek() {
    if (!confirm(`Sao chép lịch tuần ${dayText(addDays(week, -7))} - ${dayText(addDays(week, -1))} sang tuần này? Ca đã có sẽ được giữ nguyên.`)) return;
    const result = await postSchedule({ action: "copyWeek", fromWeek: addDays(week, -7), toWeek: week, branchId });
    if (result.error) setMessage({ tone: "error", text: result.error });
    else {
      setMessage({ tone: "ok", text: `Đã sao chép ${result.data.created || 0} ca.` });
      router.refresh();
    }
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Nhân viên / Lịch làm việc"
        title="Lịch làm việc"
        description={`Xếp ca cho nhân viên theo tuần${branchName ? ` tại ${branchName}` : ""}. Lịch là cơ sở để chấm công và tính lương.`}
        action={canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setManaging(true)}><Settings2 className="mr-2 size-4" />Ca làm</Button>
            <Button variant="outline" onClick={() => void copyPreviousWeek()} disabled={!shifts.length}><Copy className="mr-2 size-4" />Sao chép tuần trước</Button>
          </div>
        ) : null}
      />
      {message ? <p role={message.tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm font-semibold ${message.tone === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{message.text}</p> : null}
      {!shifts.length ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Chưa có ca làm nào. {canWrite ? "Bấm “Ca làm” để tạo ca, ví dụ Ca sáng 07:00 - 12:00." : "Nhờ quản lý tạo ca làm."}</p> : null}
      <FilterBar resultText={`${visible.length} nhân viên · ${total} ca trong tuần`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tìm kiếm nhân viên" />
        <div className="flex items-center gap-2">
          <Link aria-label="Tuần trước" href={`?week=${addDays(week, -7)}`} className="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronLeft className="size-4" /></Link>
          <span className="min-w-36 text-center text-sm font-semibold">{dayText(week)} - {dayText(addDays(week, 6))}/{addDays(week, 6).slice(0, 4)}</span>
          <Link aria-label="Tuần sau" href={`?week=${addDays(week, 7)}`} className="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronRight className="size-4" /></Link>
          <Link href="?" className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold hover:bg-slate-50">Tuần này</Link>
        </div>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[1000px] table-fixed text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="w-40 px-4 py-3 font-semibold">Nhân viên</th>
              {days.map((day, index) => (
                <th key={day} className={`px-2 py-3 text-center font-semibold ${day === today ? "bg-blue-50 text-blue-700" : ""}`}>{WEEKDAYS[index]}<span className="block text-xs font-normal">{dayText(day)}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((person) => (
              <tr key={person.id} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3"><strong>{person.name}</strong></td>
                {days.map((day) => {
                  const rows = cellRows(person.id, day);
                  return (
                    <td key={day} className={`border-l border-slate-100 p-1.5 ${day === today ? "bg-blue-50/40" : ""}`}>
                      <div className="grid gap-1">
                        {rows.map((row) => (
                          <span key={row.id} title={`${row.shiftName} ${row.startTime} - ${row.endTime}`} className={`truncate rounded border px-1.5 py-1 text-xs font-medium ${STATUS_STYLE[row.status] || STATUS_STYLE.SCHEDULED}`}>{row.shiftName}<span className="block text-[11px] font-normal opacity-80">{row.startTime} - {row.endTime}</span></span>
                        ))}
                        {canWrite && shifts.length ? (
                          <button type="button" onClick={() => setCell({ staff: person, date: day })} aria-label={`Xếp ca ${person.name} ngày ${dayText(day)}`} className="flex min-h-8 items-center justify-center rounded border border-dashed border-slate-200 text-slate-400 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600">
                            {rows.length ? <Pencil className="size-3.5" /> : <Plus className="size-4" />}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Không có nhân viên" description="Thêm nhân viên ở Hệ thống › Người dùng, rồi xếp ca tại đây." /> : null}
      </DataPanel>
      <p className="flex flex-wrap gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><span className="size-3 rounded border border-sky-200 bg-sky-50" />Chưa chấm công</span>
        <span className="inline-flex items-center gap-1"><span className="size-3 rounded border border-emerald-200 bg-emerald-50" />Đúng giờ</span>
        <span className="inline-flex items-center gap-1"><span className="size-3 rounded border border-amber-200 bg-amber-50" />Đi muộn, về sớm</span>
        <span className="inline-flex items-center gap-1"><span className="size-3 rounded border border-red-200 bg-red-50" />Nghỉ không phép</span>
      </p>
      {cell ? (
        <DayModal
          staff={cell.staff}
          date={cell.date}
          shifts={shifts}
          current={cellRows(cell.staff.id, cell.date)}
          branchId={branchId}
          onClose={() => setCell(null)}
          onSaved={() => { setCell(null); router.refresh(); }}
        />
      ) : null}
      {managing ? <ShiftsModal shifts={shifts} onClose={() => setManaging(false)} onChanged={() => router.refresh()} /> : null}
    </AdminPage>
  );
}

function DayModal({ staff, date, shifts, current, branchId, onClose, onSaved }: { staff: Staff; date: string; shifts: Shift[]; current: ScheduleRow[]; branchId: string | null; onClose: () => void; onSaved: () => void }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(current.map((row) => row.workShiftId)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const attended = new Set(current.filter((row) => row.status !== "SCHEDULED").map((row) => row.workShiftId));

  function toggle(id: string) {
    setSelected((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    const result = await postSchedule({ action: "setDay", userId: staff.id, date, workShiftIds: [...selected], branchId }).catch(() => ({ error: "Mất kết nối, vui lòng thử lại." }));
    setSaving(false);
    if (result.error) setError(result.error);
    else onSaved();
  }

  return (
    <ModalShell title={`Xếp ca ${staff.name}, ngày ${dayText(date)}/${date.slice(0, 4)}`} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-2 text-sm">
        {shifts.map((shift) => (
          <label key={shift.id} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
            <input type="checkbox" className="size-4" checked={selected.has(shift.id)} disabled={attended.has(shift.id)} onChange={() => toggle(shift.id)} />
            <span className="flex-1 font-semibold">{shift.name}</span>
            <span className="text-slate-500">{shift.startTime} - {shift.endTime}</span>
          </label>
        ))}
        {attended.size ? <p className="text-xs text-slate-500">Ca đã chấm công không bỏ được khỏi lịch.</p> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function ShiftsModal({ shifts, onClose, onChanged }: { shifts: Shift[]; onClose: () => void; onChanged: () => void }) {
  const [editing, setEditing] = useState<{ id: string | null; name: string; startTime: string; endTime: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!editing || saving) return;
    if (!editing.name.trim()) return setError("Nhập tên ca.");
    setSaving(true);
    setError("");
    const result = await postSchedule({ action: "saveShift", ...editing });
    setSaving(false);
    if (result.error) setError(result.error);
    else {
      setEditing(null);
      onChanged();
    }
  }

  async function archive(shift: Shift) {
    if (!confirm(`Ngừng dùng ca ${shift.name}? Lịch chưa làm của ca này từ hôm nay sẽ bị bỏ; lịch đã chấm công được giữ.`)) return;
    const result = await postSchedule({ action: "archiveShift", id: shift.id });
    if (result.error) setError(result.error);
    else onChanged();
  }

  return (
    <ModalShell title="Ca làm" onClose={onClose} width="max-w-2xl" footer={<Button variant="outline" onClick={onClose}>Đóng</Button>}>
      <div className="grid gap-3 text-sm">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Tên ca</th><th className="px-3 py-2">Giờ làm</th><th className="px-3 py-2 text-right">Thao tác</th></tr></thead>
          <tbody>
            {shifts.map((shift) => (
              <tr key={shift.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-semibold">{shift.name}</td>
                <td className="px-3 py-2">{shift.startTime} - {shift.endTime}{shift.endTime <= shift.startTime ? <span className="ml-1 text-xs text-slate-500">(qua đêm)</span> : null}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditing({ ...shift })} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button>
                    <button type="button" onClick={() => void archive(shift)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Ngừng dùng</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shifts.length ? <p className="py-3 text-center text-slate-500">Chưa có ca làm.</p> : null}
        {editing ? (
          <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-[1fr_8rem_8rem_auto] md:items-end">
            <Field label="Tên ca"><input className={inputClass} value={editing.name} maxLength={60} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="Ca sáng" /></Field>
            <Field label="Bắt đầu"><input className={inputClass} type="time" value={editing.startTime} onChange={(event) => setEditing({ ...editing, startTime: event.target.value })} /></Field>
            <Field label="Kết thúc"><input className={inputClass} type="time" value={editing.endTime} onChange={(event) => setEditing({ ...editing, endTime: event.target.value })} /></Field>
            <div className="flex gap-2"><Button variant="outline" onClick={() => setEditing(null)}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu ca"}</Button></div>
          </div>
        ) : (
          <div><Button variant="outline" onClick={() => setEditing({ id: null, name: "", startTime: "07:00", endTime: "12:00" })}><Plus className="mr-2 size-4" />Thêm ca</Button></div>
        )}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
