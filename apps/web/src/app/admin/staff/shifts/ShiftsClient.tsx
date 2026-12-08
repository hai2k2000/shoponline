"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { AdminPage, Button, DataPanel, EmptyState, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatCard, StatusBadge } from "@/components/admin/ui";

type ShiftRow = { id: string; userName: string; branchName: string | null; status: string; openedAt: string; closedAt: string | null; openingCash: number; expectedCash: number | null; countedCash: number | null; orders: number; revenue: number; cashIn: number; cashOut: number; note: string | null };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const when = (iso: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

export function ShiftsClient({ rows, canClose, filters, ranges, branches }: { rows: ShiftRow[]; canClose: boolean; filters: { range: string; from: string; to: string; branch: string }; ranges: Array<{ value: string; label: string }>; branches: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [closing, setClosing] = useState<ShiftRow | null>(null);
  const term = query.trim().toLowerCase();
  const visible = rows.filter((row) => (!status || row.status === status) && (!term || row.userName.toLowerCase().includes(term)));
  const closed = visible.filter((row) => row.status === "CLOSED");
  const totalDiff = closed.reduce((sum, row) => sum + ((row.countedCash ?? 0) - (row.expectedCash ?? 0)), 0);

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Nhân viên / Ca làm việc" title="Ca làm việc" description="Ca thu ngân: tiền đầu ca, thu chi tiền mặt trong ca, tiền đếm thực tế khi kết ca và chênh lệch. Thu ngân mở và kết ca ngay trên màn hình Thu ngân." />
      <RangeFilter ranges={ranges} range={filters.range} from={filters.from} to={filters.to}><BranchSelect branches={branches} value={filters.branch} /></RangeFilter>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Số ca" value={visible.length} hint={`${visible.length - closed.length} đang mở`} />
        <StatCard label="Doanh thu các ca" value={money(visible.reduce((sum, row) => sum + row.revenue, 0))} tone="emerald" />
        <StatCard label="Đơn trong ca" value={visible.reduce((sum, row) => sum + row.orders, 0)} tone="blue" />
        <StatCard label="Chênh lệch tiền mặt" value={`${totalDiff > 0 ? "+" : ""}${money(totalDiff)}`} tone={totalDiff === 0 ? "slate" : "amber"} hint="Các ca đã kết" />
      </section>
      <FilterBar resultText={`${visible.length} / ${rows.length} ca`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên nhân viên" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="OPEN">Đang mở</option><option value="CLOSED">Đã kết</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[1080px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3">Nhân viên</th><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3 text-right">Đơn</th><th className="px-4 py-3 text-right">Doanh thu</th><th className="px-4 py-3 text-right">Đầu ca</th><th className="px-4 py-3 text-right">Thu / chi TM</th><th className="px-4 py-3 text-right">Hệ thống</th><th className="px-4 py-3 text-right">Thực tế</th><th className="px-4 py-3 text-right">Chênh lệch</th><th className="px-4 py-3">Trạng thái</th>{canClose ? <th className="px-4 py-3" /> : null}</tr></thead>
          <tbody>
            {visible.map((row) => {
              const diff = row.countedCash === null || row.expectedCash === null ? null : row.countedCash - row.expectedCash;
              return (
                <tr key={row.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3"><strong>{row.userName}</strong>{branches.length > 1 && row.branchName ? <p className="text-xs text-teal-700">{row.branchName}</p> : null}{row.note ? <p className="text-xs text-slate-500">{row.note}</p> : null}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{when(row.openedAt)}<p className="text-xs text-slate-500">{row.closedAt ? `→ ${when(row.closedAt)}` : "Đang mở"}</p></td>
                  <td className="px-4 py-3 text-right">{row.orders}</td>
                  <td className="px-4 py-3 text-right">{money(row.revenue)}</td>
                  <td className="px-4 py-3 text-right">{money(row.openingCash)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">+{money(row.cashIn)} / {row.cashOut ? `-${money(row.cashOut)}` : "0"}</td>
                  <td className="px-4 py-3 text-right">{row.expectedCash === null ? "-" : money(row.expectedCash)}</td>
                  <td className="px-4 py-3 text-right">{row.countedCash === null ? "-" : money(row.countedCash)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${diff ? "text-amber-700" : ""}`}>{diff === null ? "-" : `${diff > 0 ? "+" : ""}${money(diff)}`}</td>
                  <td className="px-4 py-3">{row.status === "OPEN" ? <StatusBadge tone="blue">Đang mở</StatusBadge> : <StatusBadge tone="slate">Đã kết</StatusBadge>}</td>
                  {canClose ? <td className="px-4 py-3 text-right">{row.status === "OPEN" ? <Button variant="outline" onClick={() => setClosing(row)}>Kết ca</Button> : null}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Chưa có ca làm việc" description="Thu ngân mở ca trên màn hình Thu ngân trước khi bán." /> : null}
      </DataPanel>
      {closing ? <CloseShiftModal row={closing} onClose={() => setClosing(null)} onDone={() => { setClosing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function CloseShiftModal({ row, onClose, onDone }: { row: ShiftRow; onClose: () => void; onDone: () => void }) {
  const [counted, setCounted] = useState(row.expectedCash ?? 0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/shifts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "close", id: row.id, countedCash: counted, note: note.trim() || null }) });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setError(data.error || "Không thể kết ca.");
      else onDone();
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <ModalShell title={`Kết ca của ${row.userName}`} onClose={onClose} width="max-w-md" footer={<><Button variant="outline" onClick={onClose}>Huỷ</Button><Button onClick={() => void submit()} disabled={busy}>{busy ? "Đang lưu..." : "Kết ca"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <p>Tiền mặt theo hệ thống: <strong>{money(row.expectedCash ?? 0)}</strong></p>
        <label className="grid gap-1 font-semibold text-slate-700">Tiền mặt thực tế<input className={`${inputClass} w-full text-right`} inputMode="numeric" value={counted || ""} onChange={(event) => setCounted(Number(event.target.value.replace(/\D/g, "")) || 0)} /></label>
        <label className="grid gap-1 font-semibold text-slate-700">Ghi chú<input className={`${inputClass} w-full`} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
