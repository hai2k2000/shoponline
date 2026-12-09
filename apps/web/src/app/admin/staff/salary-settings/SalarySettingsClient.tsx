"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField } from "@/components/admin/ui";

type Settings = { lateFine: number; earlyFine: number; overtimeMultiplier: number; overtimeMinMinutes: number; standardMonthHours: number };
type Holiday = { id: string; date: string; name: string; multiplier: number };
type Component = { id: string; userId: string; kind: "ALLOWANCE" | "DEDUCTION"; name: string; amount: number; per: "MONTH" | "WORKDAY" };
type UserOption = { id: string; name: string; salary: string };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const parseNumber = (value: string) => Number(value.replace(/\./g, "").replace(",", ".")) || 0;
const dateText = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/staff/salary-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu thiết lập lương.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function SalarySettingsClient({ settings, holidays, components, users, canWrite }: { settings: Settings; holidays: Holiday[]; components: Component[]; users: UserOption[]; canWrite: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"staff" | "rules" | "holidays">("staff");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(body: unknown, done?: () => void) {
    setError("");
    setNotice("");
    const message = await post(body);
    if (message) setError(message);
    else {
      done?.();
      setNotice("Đã lưu.");
      router.refresh();
    }
    return !message;
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Nhân viên / Thiết lập lương"
        title="Thiết lập lương"
        description="Phụ cấp, giảm trừ cố định theo từng nhân viên; phạt đi muộn, về sớm; làm thêm giờ và ngày lễ. Bảng lương dùng các thiết lập này khi tạo hoặc tính lại (lương chính theo kiểu lương đặt ở Quản lý người dùng)."
      />
      <div className="flex w-fit rounded-lg bg-slate-100 p-1 text-sm font-semibold">
        {([["staff", "Phụ cấp, giảm trừ"], ["rules", "Đi muộn, về sớm, làm thêm"], ["holidays", "Ngày lễ"]] as const).map(([value, label]) => (
          <button key={value} type="button" onClick={() => setTab(value)} className={`rounded-md px-3 py-1.5 ${tab === value ? "bg-white shadow-sm" : "text-slate-600"}`}>{label}</button>
        ))}
      </div>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p> : null}
      {tab === "staff" ? <StaffComponents users={users} components={components} canWrite={canWrite} run={run} /> : null}
      {tab === "rules" ? <Rules settings={settings} canWrite={canWrite} run={run} /> : null}
      {tab === "holidays" ? <Holidays holidays={holidays} canWrite={canWrite} run={run} /> : null}
    </AdminPage>
  );
}

type RunFn = (body: unknown, done?: () => void) => Promise<boolean>;

function StaffComponents({ users, components, canWrite, run }: { users: UserOption[]; components: Component[]; canWrite: boolean; run: RunFn }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ userId: string; row: Component | null } | null>(null);
  const term = query.trim().toLowerCase();
  const shown = users.filter((user) => !term || user.name.toLowerCase().includes(term));
  return (
    <>
      <FilterBar resultText={`${components.length} khoản đang áp dụng`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên nhân viên" />
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Nhân viên</th>
              <th className="px-4 py-3 font-semibold">Lương chính</th>
              <th className="px-4 py-3 font-semibold">Phụ cấp</th>
              <th className="px-4 py-3 font-semibold">Giảm trừ</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((user) => {
              const mine = components.filter((row) => row.userId === user.id);
              const chips = (kind: Component["kind"]) => mine.filter((row) => row.kind === kind).map((row) => (
                <button key={row.id} type="button" disabled={!canWrite} onClick={() => setEditing({ userId: user.id, row })} className={`rounded-full px-2 py-0.5 text-xs ${kind === "ALLOWANCE" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
                  {row.name} {money(row.amount)}/{row.per === "WORKDAY" ? "ngày công" : "tháng"}
                </button>
              ));
              return (
                <tr key={user.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-semibold">{user.name}</td>
                  <td className="px-4 py-3 text-slate-600">{user.salary}</td>
                  <td className="px-4 py-3"><div className="flex max-w-xs flex-wrap gap-1">{chips("ALLOWANCE")}</div></td>
                  <td className="px-4 py-3"><div className="flex max-w-xs flex-wrap gap-1">{chips("DEDUCTION")}</div></td>
                  <td className="px-4 py-3 text-right">{canWrite ? <button type="button" onClick={() => setEditing({ userId: user.id, row: null })} className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Plus className="size-4" />Thêm khoản</button> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length ? <EmptyState title="Không có nhân viên" description="Thử tìm tên khác." /> : null}
      </DataPanel>
      {editing ? <ComponentModal user={users.find((user) => user.id === editing.userId)!} row={editing.row} run={run} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function ComponentModal({ user, row, run, onClose }: { user: UserOption; row: Component | null; run: RunFn; onClose: () => void }) {
  const [kind, setKind] = useState<Component["kind"]>(row?.kind || "ALLOWANCE");
  const [name, setName] = useState(row?.name || "");
  const [amount, setAmount] = useState(row ? money(row.amount) : "");
  const [per, setPer] = useState<Component["per"]>(row?.per || "MONTH");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    setBusy(true);
    await run({ action: "component", id: row?.id || null, userId: user.id, kind, name: name.trim(), amount: parseNumber(amount), per }, onClose);
    setBusy(false);
  }
  async function remove() {
    if (!row || busy || !window.confirm(`Xóa ${row.name} của ${user.name}?`)) return;
    setBusy(true);
    await run({ action: "deleteComponent", id: row.id }, onClose);
    setBusy(false);
  }
  return (
    <ModalShell title={`${row ? "Sửa" : "Thêm"} phụ cấp/giảm trừ: ${user.name}`} onClose={onClose} width="max-w-lg" footer={<>{row ? <Button tone="red" variant="outline" disabled={busy} onClick={() => void remove()}><Trash2 className="mr-1 size-4" />Xóa</Button> : null}<Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy || !name.trim() || !(parseNumber(amount) > 0)} onClick={() => void save()}>Lưu</Button></>}>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <Field label="Loại"><select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as Component["kind"])}><option value="ALLOWANCE">Phụ cấp</option><option value="DEDUCTION">Giảm trừ</option></select></Field>
        <Field label="Tên khoản *"><input className={inputClass} value={name} maxLength={80} placeholder={kind === "ALLOWANCE" ? "Phụ cấp ăn trưa" : "Đồng phục"} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Số tiền *"><input className={inputClass} inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
        <Field label="Tính theo"><select className={inputClass} value={per} onChange={(event) => setPer(event.target.value as Component["per"])}><option value="MONTH">Mỗi tháng</option><option value="WORKDAY">Mỗi ngày công (ca có làm)</option></select></Field>
      </div>
    </ModalShell>
  );
}

function Rules({ settings, canWrite, run }: { settings: Settings; canWrite: boolean; run: RunFn }) {
  const [lateFine, setLateFine] = useState(money(settings.lateFine));
  const [earlyFine, setEarlyFine] = useState(money(settings.earlyFine));
  const [multiplier, setMultiplier] = useState(String(settings.overtimeMultiplier));
  const [minMinutes, setMinMinutes] = useState(String(settings.overtimeMinMinutes));
  const [hours, setHours] = useState(String(settings.standardMonthHours));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    await run({ action: "settings", lateFine: parseNumber(lateFine), earlyFine: parseNumber(earlyFine), overtimeMultiplier: Number(multiplier.replace(",", ".")) || 1, overtimeMinMinutes: Math.floor(Number(minMinutes) || 0), standardMonthHours: Math.floor(Number(hours) || 208) });
    setBusy(false);
  }
  return (
    <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Phạt mỗi lần đi muộn"><input className={inputClass} inputMode="numeric" disabled={!canWrite} value={lateFine} onChange={(event) => setLateFine(event.target.value)} /></Field>
        <Field label="Phạt mỗi lần về sớm"><input className={inputClass} inputMode="numeric" disabled={!canWrite} value={earlyFine} onChange={(event) => setEarlyFine(event.target.value)} /></Field>
        <Field label="Hệ số lương làm thêm giờ"><input className={inputClass} inputMode="decimal" disabled={!canWrite} value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></Field>
        <Field label="Tính làm thêm khi ra ca trễ từ (phút)"><input className={inputClass} inputMode="numeric" disabled={!canWrite} value={minMinutes} onChange={(event) => setMinMinutes(event.target.value)} /></Field>
        <Field label="Giờ công chuẩn mỗi tháng (quy đổi lương tháng ra giờ)"><input className={inputClass} inputMode="numeric" disabled={!canWrite} value={hours} onChange={(event) => setHours(event.target.value)} /></Field>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
        <li>Đi muộn, về sớm lấy từ chấm công (trễ hơn 5 phút so với giờ ca).</li>
        <li>Làm thêm giờ = số phút ra ca sau giờ kết thúc ca × lương giờ × hệ số. Lương theo giờ đã trả giờ làm thêm trong lương chính nên chỉ cộng phần chênh hệ số.</li>
        <li>Lương giờ: theo giờ = mức lương; theo ca = lương ca ÷ độ dài ca; cố định tháng = lương tháng ÷ giờ công chuẩn.</li>
      </ul>
      {canWrite ? <div><Button disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu..." : "Lưu thiết lập"}</Button></div> : null}
    </section>
  );
}

function Holidays({ holidays, canWrite, run }: { holidays: Holiday[]; canWrite: boolean; run: RunFn }) {
  const [editing, setEditing] = useState<Holiday | "new" | null>(null);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Ca có làm trong ngày lễ được trả thêm (hệ số − 1) × lương của ca đó. Ví dụ hệ số 3 = trả 300%.</p>
        {canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Ngày lễ</Button> : null}
      </div>
      <DataPanel>
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3 font-semibold">Ngày</th><th className="px-4 py-3 font-semibold">Tên ngày lễ</th><th className="px-4 py-3 text-right font-semibold">Hệ số lương</th><th className="px-4 py-3 text-right font-semibold">Thao tác</th></tr></thead>
          <tbody>
            {holidays.map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold">{dateText(row.date)}</td>
                <td className="px-4 py-3">{row.name}</td>
                <td className="px-4 py-3 text-right">×{row.multiplier}</td>
                <td className="px-4 py-3">{canWrite ? <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditing(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Pencil className="size-4" />Sửa</button><button type="button" aria-label={`Xóa ${row.name}`} onClick={() => { if (window.confirm(`Xóa ngày lễ ${row.name}?`)) void run({ action: "deleteHoliday", id: row.id }); }} className="grid size-9 place-items-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button></div> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!holidays.length ? <EmptyState title="Chưa có ngày lễ" description="Thêm Tết, 30/4, 1/5, 2/9... để tính lương ngày lễ." /> : null}
      </DataPanel>
      {editing ? <HolidayModal row={editing === "new" ? null : editing} run={run} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function HolidayModal({ row, run, onClose }: { row: Holiday | null; run: RunFn; onClose: () => void }) {
  const [date, setDate] = useState(row?.date || "");
  const [name, setName] = useState(row?.name || "");
  const [multiplier, setMultiplier] = useState(String(row?.multiplier || 3));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    await run({ action: "holiday", id: row?.id || null, date, name: name.trim(), multiplier: Number(multiplier.replace(",", ".")) || 1 }, onClose);
    setBusy(false);
  }
  return (
    <ModalShell title={row ? "Sửa ngày lễ" : "Thêm ngày lễ"} onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={onClose}>Bỏ qua</Button><Button disabled={busy || !date || !name.trim()} onClick={() => void save()}>Lưu</Button></>}>
      <div className="grid gap-4 text-sm">
        <Field label="Ngày *"><input type="date" className={inputClass} value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        <Field label="Tên ngày lễ *"><input className={inputClass} value={name} maxLength={80} placeholder="Quốc khánh" onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Hệ số lương"><input className={inputClass} inputMode="decimal" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></Field>
      </div>
    </ModalShell>
  );
}
