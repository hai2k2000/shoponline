"use client";

import { useState } from "react";
import { AdminPage, DataPanel, EmptyState, FilterBar, PageHeader, Pagination, SearchField, SelectField, StatCard, StatusBadge, type Tone } from "@/components/admin/ui";

type BatchRow = { id: string; productName: string; sku: string; branchId: string; branchName: string; code: string; expiryDate: string | null; daysLeft: number | null; quantity: number; value: number };
type Branch = { id: string; name: string };
type Status = "expired" | "soon" | "ok" | "none";

const PAGE_SIZE = 20;
const money = (value: number) => value.toLocaleString("vi-VN");
const statusLabels: Record<Status, string> = { expired: "Đã hết hạn", soon: "Sắp hết hạn", ok: "Còn hạn", none: "Chưa có hạn" };
const statusTones: Record<Status, Tone> = { expired: "red", soon: "amber", ok: "emerald", none: "slate" };

function statusOf(row: BatchRow, warnDays: number): Status {
  if (row.daysLeft === null) return "none";
  if (row.daysLeft < 0) return "expired";
  return row.daysLeft <= warnDays ? "soon" : "ok";
}

function dayText(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

export function BatchesClient({ rows, branches }: { rows: BatchRow[]; branches: Branch[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [branchId, setBranchId] = useState("");
  const [warnDays, setWarnDays] = useState(30);
  const [page, setPage] = useState(1);
  const term = query.trim().toLowerCase();
  const inBranch = rows.filter((row) => !branchId || row.branchId === branchId);
  const filtered = inBranch.filter((row) => (!status || statusOf(row, warnDays) === status) && (!term || `${row.productName} ${row.sku} ${row.code}`.toLowerCase().includes(term)));
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const count = (which: Status) => inBranch.filter((row) => statusOf(row, warnDays) === which);
  const sum = (list: BatchRow[]) => list.reduce((total, row) => total + row.value, 0);
  const reset = () => setPage(1);

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Kho hàng" title="Lô, hạn sử dụng" description="Tồn theo lô của hàng quản lý hạn sử dụng. Bán hàng tự xuất lô hết hạn trước." />
      <div className="grid gap-3 md:grid-cols-3">
        <StatCard label="Lô đã hết hạn" value={count("expired").length} hint={`Giá trị vốn ${money(sum(count("expired")))}`} tone="red" />
        <StatCard label={`Sắp hết hạn (≤ ${warnDays} ngày)`} value={count("soon").length} hint={`Giá trị vốn ${money(sum(count("soon")))}`} tone="amber" />
        <StatCard label="Tổng lô còn tồn" value={inBranch.length} hint={`Giá trị vốn ${money(sum(inBranch))}`} />
      </div>
      <FilterBar resultText={`${filtered.length} lô`}>
        <SearchField value={query} onChange={(value) => { setQuery(value); reset(); }} placeholder="Tên hàng, mã hàng, số lô" />
        <SelectField label="Trạng thái" value={status} onChange={(value) => { setStatus(value); reset(); }}>
          <option value="">Tất cả</option>
          {(Object.keys(statusLabels) as Status[]).map((key) => <option key={key} value={key}>{statusLabels[key]}</option>)}
        </SelectField>
        <SelectField label="Cảnh báo trước" value={String(warnDays)} onChange={(value) => { setWarnDays(Number(value)); reset(); }}>
          {[7, 15, 30, 60, 90].map((days) => <option key={days} value={days}>{days} ngày</option>)}
        </SelectField>
        {branches.length > 1 ? (
          <SelectField label="Chi nhánh" value={branchId} onChange={(value) => { setBranchId(value); reset(); }}>
            <option value="">Tất cả</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </SelectField>
        ) : null}
      </FilterBar>
      <DataPanel>
        {shown.length ? (
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3">Mã hàng</th>
                <th className="px-4 py-3">Tên hàng</th>
                <th className="px-4 py-3">Số lô</th>
                <th className="px-4 py-3">Hạn sử dụng</th>
                <th className="px-4 py-3">Trạng thái</th>
                {branches.length > 1 ? <th className="px-4 py-3">Chi nhánh</th> : null}
                <th className="px-4 py-3 text-right">Tồn</th>
                <th className="px-4 py-3 text-right">Giá trị vốn</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const rowStatus = statusOf(row, warnDays);
                return (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-mono text-xs">{row.sku}</td>
                    <td className="px-4 py-3">{row.productName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{row.code}</td>
                    <td className="px-4 py-3">{row.expiryDate ? dayText(row.expiryDate) : "-"}</td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusTones[rowStatus]}>
                        {statusLabels[rowStatus]}
                        {row.daysLeft !== null && row.daysLeft >= 0 && rowStatus === "soon" ? ` (còn ${row.daysLeft} ngày)` : ""}
                      </StatusBadge>
                    </td>
                    {branches.length > 1 ? <td className="px-4 py-3">{row.branchName}</td> : null}
                    <td className="px-4 py-3 text-right font-semibold">{row.quantity}</td>
                    <td className="px-4 py-3 text-right">{money(row.value)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <EmptyState title="Không có lô phù hợp" description="Bật 'Quản lý theo lô và hạn sử dụng' ở hàng hóa, rồi nhập hàng kèm số lô và hạn sử dụng." />
        )}
        <Pagination page={current} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>
    </AdminPage>
  );
}
