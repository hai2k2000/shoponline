"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Plus, Trash2 } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Item = {
  id: string;
  userName: string;
  salaryType: string;
  salaryRate: number;
  scheduledShifts: number;
  workedShifts: number;
  workedMinutes: number;
  baseSalary: number;
  overtimeMinutes: number;
  overtimePay: number;
  holidayShifts: number;
  holidayPay: number;
  allowance: number;
  lateCount: number;
  earlyCount: number;
  penalty: number;
  fixedDeduction: number;
  breakdown: Array<{ kind: string; name: string; amount: number }>;
  commission: number;
  bonus: number;
  deduction: number;
  total: number;
  paidAmount: number;
  note: string | null;
};
type PayrollRow = {
  id: string;
  code: string;
  month: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  note: string | null;
  createdBy: string;
  createdAt: string;
  finalizedAt: string | null;
  items: Item[];
};

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const monthText = (month: string) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;
const SALARY_TYPES: Record<string, string> = { NONE: "Không lương cứng", SHIFT: "Theo ca", HOUR: "Theo giờ", MONTH: "Cố định tháng" };
const UNIT: Record<string, string> = { SHIFT: "ca", HOUR: "giờ", MONTH: "tháng" };

function statusBadge(row: Pick<PayrollRow, "status" | "totalAmount" | "paidAmount">) {
  if (row.status === "CANCELLED") return <StatusBadge tone="slate">Đã hủy</StatusBadge>;
  if (row.status === "DRAFT") return <StatusBadge tone="amber">Tạm tính</StatusBadge>;
  if (row.paidAmount >= row.totalAmount) return <StatusBadge tone="emerald">Đã thanh toán</StatusBadge>;
  if (row.paidAmount > 0) return <StatusBadge tone="blue">Trả một phần</StatusBadge>;
  return <StatusBadge tone="blue">Đã chốt lương</StatusBadge>;
}

async function postPayroll(body: unknown) {
  const response = await fetch("/api/admin/staff/payroll", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
  return response.ok ? { error: null, id: data.id || null } : { error: data.error || "Không thể lưu bảng lương.", id: null };
}

export function PayrollClient({ rows, thisMonth, branchId, canWrite }: { rows: PayrollRow[]; thisMonth: string; branchId: string | null; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!term || row.code.toLowerCase().includes(term) || row.month.includes(term) || monthText(row.month).includes(term)) && (!status || row.status === status));
  const open = rows.find((row) => row.id === openId) || null;

  async function cancel(row: PayrollRow) {
    if (!confirm(`Hủy bảng lương ${row.code} tháng ${monthText(row.month)}?`)) return;
    setError("");
    const result = await postPayroll({ action: "cancel", id: row.id });
    if (result.error) setError(result.error);
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Nhân viên / Bảng lương"
        title="Bảng lương"
        description="Tính lương tháng từ lịch làm việc, chấm công, thiết lập lương của nhân viên và hoa hồng doanh số. Trả lương tạo phiếu chi “Chi trả lương” trong Sổ quỹ."
        action={canWrite ? <Button onClick={() => setCreating(true)}><Plus className="mr-2 size-4" />Tạo bảng lương</Button> : null}
      />
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} bảng lương`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tìm kiếm mã, tháng" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="DRAFT">Tạm tính</option><option value="FINALIZED">Đã chốt lương</option><option value="CANCELLED">Đã hủy</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã</th>
              <th className="px-4 py-3 font-semibold">Kỳ lương</th>
              <th className="px-4 py-3 text-right font-semibold">Nhân viên</th>
              <th className="px-4 py-3 text-right font-semibold">Tổng lương</th>
              <th className="px-4 py-3 text-right font-semibold">Đã trả</th>
              <th className="px-4 py-3 text-right font-semibold">Còn cần trả</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong className="font-mono">{row.code}</strong>{row.note ? <p className="text-xs text-slate-500">{row.note}</p> : null}</td>
                <td className="px-4 py-3">Tháng {monthText(row.month)}<p className="text-xs text-slate-500">{row.createdBy}</p></td>
                <td className="px-4 py-3 text-right">{row.items.length}</td>
                <td className="px-4 py-3 text-right font-semibold">{money(row.totalAmount)}</td>
                <td className="px-4 py-3 text-right">{money(row.paidAmount)}</td>
                <td className="px-4 py-3 text-right">{row.status === "CANCELLED" ? "—" : money(row.totalAmount - row.paidAmount)}</td>
                <td className="px-4 py-3">{statusBadge(row)}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setOpenId(row.id)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50"><Eye className="size-4" />{canWrite && row.status === "DRAFT" ? "Mở" : "Xem"}</button>
                    {canWrite && row.status !== "CANCELLED" && row.paidAmount === 0 ? <button type="button" onClick={() => void cancel(row)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="size-4" />Hủy</button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có bảng lương" description="Thiết lập kiểu lương cho nhân viên ở Hệ thống › Người dùng, xếp lịch và chấm công, rồi tạo bảng lương theo tháng." /> : null}
      </DataPanel>
      {creating ? <CreateModal thisMonth={thisMonth} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpenId(id); router.refresh(); }} /> : null}
      {open ? <PayrollModal row={open} canWrite={canWrite} branchId={branchId} onClose={() => setOpenId(null)} onChanged={() => router.refresh()} /> : null}
    </AdminPage>
  );
}

function CreateModal({ thisMonth, onClose, onCreated }: { thisMonth: string; onClose: () => void; onCreated: (id: string | null) => void }) {
  const [month, setMonth] = useState(thisMonth);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    if (!/^\d{4}-\d{2}$/.test(month)) return setError("Chọn tháng.");
    setSaving(true);
    setError("");
    const result = await postPayroll({ action: "create", month, note: note.trim() || null }).catch(() => ({ error: "Mất kết nối, vui lòng thử lại.", id: null }));
    setSaving(false);
    if (result.error) setError(result.error);
    else onCreated(result.id);
  }

  return (
    <ModalShell title="Tạo bảng lương" onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang tính..." : "Tạo và tính lương"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <Field label="Kỳ lương (tháng)"><input className={inputClass} type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></Field>
        <Field label="Ghi chú"><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></Field>
        <p className="text-slate-500">Lương được tính từ ca đã chấm công trong tháng, kiểu lương và mức lương của từng nhân viên, cộng hoa hồng doanh số. Thưởng và giảm trừ nhập ở bước sau.</p>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function PayrollModal({ row, canWrite, branchId, onClose, onChanged }: { row: PayrollRow; canWrite: boolean; branchId: string | null; onClose: () => void; onChanged: () => void }) {
  const editable = canWrite && row.status === "DRAFT";
  const [edits, setEdits] = useState<Record<string, { bonus: number; deduction: number; note: string }>>(() => Object.fromEntries(row.items.map((item) => [item.id, { bonus: item.bonus, deduction: item.deduction, note: item.note || "" }])));
  const [note, setNote] = useState(row.note || "");
  const [fund, setFund] = useState("CASH");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = row.items.some((item) => edits[item.id] && (edits[item.id].bonus !== item.bonus || edits[item.id].deduction !== item.deduction || edits[item.id].note !== (item.note || ""))) || note !== (row.note || "");
  const totalOf = (item: Item) => (editable ? Math.max(0, item.baseSalary + item.overtimePay + item.holidayPay + item.allowance + item.commission + (edits[item.id]?.bonus || 0) - item.penalty - item.fixedDeduction - (edits[item.id]?.deduction || 0)) : item.total);
  const grand = row.items.reduce((sum, item) => sum + totalOf(item), 0);
  const remaining = row.items.reduce((sum, item) => sum + Math.max(0, item.total - item.paidAmount), 0);

  function setEdit(id: string, key: "bonus" | "deduction" | "note", value: string) {
    setEdits((current) => ({ ...current, [id]: { ...current[id], [key]: key === "note" ? value : Number(value.replace(/\D/g, "")) || 0 } }));
  }

  async function run(body: Record<string, unknown>, confirmText?: string) {
    if (busy || (confirmText && !confirm(confirmText))) return false;
    setBusy(true);
    setError("");
    const result = await postPayroll(body).catch(() => ({ error: "Mất kết nối, vui lòng thử lại.", id: null }));
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return false;
    }
    onChanged();
    return true;
  }

  const saveEdits = () => run({ action: "update", id: row.id, note: note.trim() || null, items: row.items.map((item) => ({ id: item.id, bonus: edits[item.id]?.bonus || 0, deduction: edits[item.id]?.deduction || 0, note: edits[item.id]?.note.trim() || null })) });

  async function finalize() {
    if (dirty && !(await saveEdits())) return;
    await run({ action: "finalize", id: row.id }, `Chốt bảng lương ${row.code}? Sau khi chốt không sửa được thưởng, giảm trừ.`);
  }

  return (
    <ModalShell
      title={`Bảng lương ${row.code}, tháng ${monthText(row.month)}`}
      onClose={onClose}
      width="max-w-7xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Đóng</Button>
          {editable ? <Button variant="outline" disabled={busy} onClick={() => void run({ action: "recalculate", id: row.id })}>Tính lại</Button> : null}
          {editable ? <Button variant="outline" disabled={busy || !dirty} onClick={() => void saveEdits()}>Lưu tạm</Button> : null}
          {editable ? <Button disabled={busy} onClick={() => void finalize()}>Chốt lương</Button> : null}
          {canWrite && row.status === "FINALIZED" && remaining > 0 ? <Button disabled={busy} onClick={() => void run({ action: "pay", id: row.id, fund, itemIds: null, branchId }, `Trả ${money(remaining)}đ lương cho ${row.items.filter((item) => item.total > item.paidAmount).length} nhân viên từ ${fund === "CASH" ? "tiền mặt" : "ngân hàng"}?`)}>Thanh toán tất cả</Button> : null}
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          {statusBadge(row)}
          <span>Tạo bởi {row.createdBy || "—"}</span>
          <span>Tổng lương <strong className="text-slate-900">{money(grand)}</strong></span>
          <span>Đã trả <strong className="text-slate-900">{money(row.paidAmount)}</strong></span>
          {canWrite && row.status === "FINALIZED" && remaining > 0 ? (
            <label className="ml-auto flex items-center gap-2">Trả từ
              <select className={inputClass} value={fund} onChange={(event) => setFund(event.target.value)}><option value="CASH">Tiền mặt</option><option value="BANK">Ngân hàng</option></select>
            </label>
          ) : null}
        </div>
        <div className="max-h-[55vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[1240px] text-left">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2">Nhân viên</th>
                <th className="px-3 py-2">Lương</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">Ca làm / lịch</th>
                <th className="px-3 py-2 text-right">Giờ công</th>
                <th className="px-3 py-2 text-right">Lương chính</th>
                <th className="px-3 py-2 text-right">Làm thêm, ngày lễ</th>
                <th className="px-3 py-2 text-right">Phụ cấp</th>
                <th className="px-3 py-2 text-right">Hoa hồng</th>
                <th className="px-3 py-2 text-right">Phạt, giảm trừ cố định</th>
                <th className="px-3 py-2 text-right">Thưởng</th>
                <th className="px-3 py-2 text-right">Giảm trừ khác</th>
                <th className="px-3 py-2 text-right">Tổng</th>
                <th className="px-3 py-2 text-right">Đã trả</th>
                {canWrite && row.status === "FINALIZED" ? <th className="px-3 py-2" /> : null}
              </tr>
            </thead>
            <tbody>
              {row.items.map((item) => (
                <tr key={item.id} className="border-t border-slate-100 align-top">
                  <td className="px-3 py-2"><strong>{item.userName}</strong>{editable ? <input aria-label={`Ghi chú ${item.userName}`} className={`${inputClass} mt-1 h-8 w-full text-xs`} placeholder="Ghi chú" value={edits[item.id]?.note || ""} maxLength={200} onChange={(event) => setEdit(item.id, "note", event.target.value)} /> : item.note ? <p className="text-xs text-slate-500">{item.note}</p> : null}</td>
                  <td className="px-3 py-2">{SALARY_TYPES[item.salaryType] || item.salaryType}{item.salaryType !== "NONE" ? <p className="text-xs text-slate-500">{money(item.salaryRate)}/{UNIT[item.salaryType]}</p> : null}</td>
                  <td className="px-3 py-2 text-right">{item.workedShifts} / {item.scheduledShifts}</td>
                  <td className="px-3 py-2 text-right">{(item.workedMinutes / 60).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}</td>
                  <td className="px-3 py-2 text-right">{money(item.baseSalary)}</td>
                  <td className="px-3 py-2 text-right">
                    {money(item.overtimePay + item.holidayPay)}
                    {item.overtimeMinutes ? <p className="text-xs text-slate-500">Thêm {(item.overtimeMinutes / 60).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giờ</p> : null}
                    {item.holidayShifts ? <p className="text-xs text-slate-500">{item.holidayShifts} ca ngày lễ</p> : null}
                  </td>
                  <td className="px-3 py-2 text-right" title={item.breakdown.filter((line) => line.kind === "ALLOWANCE").map((line) => `${line.name}: ${money(line.amount)}`).join("\n")}>{money(item.allowance)}</td>
                  <td className="px-3 py-2 text-right">{money(item.commission)}</td>
                  <td className="px-3 py-2 text-right" title={item.breakdown.filter((line) => line.kind === "DEDUCTION").map((line) => `${line.name}: ${money(line.amount)}`).join("\n")}>
                    {item.penalty + item.fixedDeduction ? `-${money(item.penalty + item.fixedDeduction)}` : "0"}
                    {item.lateCount || item.earlyCount ? <p className="text-xs text-red-600">{[item.lateCount ? `${item.lateCount} lần muộn` : "", item.earlyCount ? `${item.earlyCount} lần về sớm` : ""].filter(Boolean).join(", ")}</p> : null}
                  </td>
                  <td className="px-3 py-2 text-right">{editable ? <input aria-label={`Thưởng ${item.userName}`} inputMode="numeric" className={`${inputClass} ml-auto h-8 w-24 text-right`} value={money(edits[item.id]?.bonus || 0)} onChange={(event) => setEdit(item.id, "bonus", event.target.value)} /> : money(item.bonus)}</td>
                  <td className="px-3 py-2 text-right">{editable ? <input aria-label={`Giảm trừ ${item.userName}`} inputMode="numeric" className={`${inputClass} ml-auto h-8 w-24 text-right`} value={money(edits[item.id]?.deduction || 0)} onChange={(event) => setEdit(item.id, "deduction", event.target.value)} /> : money(item.deduction)}</td>
                  <td className="px-3 py-2 text-right font-semibold">{money(totalOf(item))}</td>
                  <td className="px-3 py-2 text-right">{money(item.paidAmount)}</td>
                  {canWrite && row.status === "FINALIZED" ? (
                    <td className="px-3 py-2 text-right">{item.total > item.paidAmount ? <button type="button" disabled={busy} onClick={() => void run({ action: "pay", id: row.id, fund, itemIds: [item.id], branchId }, `Trả ${money(item.total - item.paidAmount)}đ lương cho ${item.userName}?`)} className="inline-flex min-h-8 items-center rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold hover:bg-slate-50">Trả lương</button> : <span className="text-xs text-emerald-700">Đã trả đủ</span>}</td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editable ? <Field label="Ghi chú bảng lương"><input className={inputClass} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></Field> : null}
        {editable ? <p className="text-xs text-slate-500">“Tính lại” cập nhật số ca, giờ công, làm thêm, ngày lễ, phụ cấp, phạt và hoa hồng theo dữ liệu mới nhất, giữ nguyên thưởng và giảm trừ đã nhập.</p> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
