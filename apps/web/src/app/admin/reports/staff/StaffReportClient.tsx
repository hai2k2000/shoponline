"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { BranchSelect } from "@/components/admin/BranchSelect";
import { RangeFilter } from "@/components/admin/RangeFilter";
import { AdminPage, DataPanel, EmptyState, FilterBar, PageHeader, SearchField, StatCard } from "@/components/admin/ui";
import type { StaffSalesRow } from "@/server/services/staff-service";

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const ROLE: Record<string, string> = { ADMIN: "Quản trị", MANAGER: "Quản lý", SALES: "Bán hàng", WAREHOUSE: "Kho", ACCOUNTANT: "Kế toán", MARKETING: "Marketing" };

export function StaffReportClient({ rows, filters, ranges, branches }: { rows: StaffSalesRow[]; filters: { range: string; from: string; to: string; branch: string }; ranges: Array<{ value: string; label: string }>; branches: Array<{ id: string; name: string }> }) {
  const [query, setQuery] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);
  const term = query.trim().toLowerCase();
  const visible = rows.filter((row) => (!onlyActive || row.orders > 0) && (!term || row.name.toLowerCase().includes(term)));
  const total = visible.reduce((sum, row) => ({ orders: sum.orders + row.orders, net: sum.net + row.netSales, returns: sum.returns + row.returns, commission: sum.commission + row.commission }), { orders: 0, net: 0, returns: 0, commission: 0 });

  function exportCsv() {
    const header = ["Nhân viên", "Vai trò", "Số đơn", "Doanh thu", "Trả hàng", "Doanh thu thuần", "Mức hoa hồng", "Hoa hồng"];
    const body = visible.map((row) => [row.name, ROLE[row.role] || row.role, row.orders, row.grossSales, row.returns, row.netSales, row.commissionTable || `${row.commissionPercent}%`, row.commission]);
    const csv = [header, ...body].map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "bao-cao-nhan-vien.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Báo cáo / Nhân viên"
        title="Báo cáo nhân viên"
        description="Doanh số và hoa hồng theo nhân viên bán. Tính trên đơn hoàn thành (tiền hàng trừ giảm giá, không gồm phí giao), trừ tiền đã hoàn trả. Hoa hồng theo bảng hoa hồng của nhân viên (Nhân viên › Bảng hoa hồng), nếu không có thì theo % đặt ở Quản lý người dùng."
        action={<button type="button" onClick={exportCsv} className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50"><Download className="size-4" />Xuất CSV</button>}
      />
      <RangeFilter ranges={ranges} range={filters.range} from={filters.from} to={filters.to}><BranchSelect branches={branches} value={filters.branch} /></RangeFilter>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Số đơn" value={total.orders} />
        <StatCard label="Doanh thu thuần" value={money(total.net)} tone="emerald" />
        <StatCard label="Trả hàng" value={money(total.returns)} tone={total.returns ? "amber" : "slate"} />
        <StatCard label="Tổng hoa hồng" value={money(total.commission)} tone="blue" />
      </section>
      <FilterBar resultText={`${visible.length} / ${rows.length} nhân viên`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên nhân viên" />
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-4" checked={onlyActive} onChange={(event) => setOnlyActive(event.target.checked)} />Chỉ nhân viên có đơn</label>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3">Nhân viên</th><th className="px-4 py-3 text-right">Số đơn</th><th className="px-4 py-3 text-right">Doanh thu</th><th className="px-4 py-3 text-right">Trả hàng</th><th className="px-4 py-3 text-right">Doanh thu thuần</th><th className="px-4 py-3 text-right">Mức hoa hồng</th><th className="px-4 py-3 text-right">Hoa hồng</th></tr></thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.userId} className="border-t border-slate-100">
                <td className="px-4 py-3"><strong>{row.name}</strong><p className="text-xs text-slate-500">{ROLE[row.role] || row.role}</p></td>
                <td className="px-4 py-3 text-right">{row.orders}</td>
                <td className="px-4 py-3 text-right">{money(row.grossSales)}</td>
                <td className="px-4 py-3 text-right">{row.returns ? `-${money(row.returns)}` : "0"}</td>
                <td className="px-4 py-3 text-right font-semibold">{money(row.netSales)}</td>
                <td className="px-4 py-3 text-right">{row.commissionTable ? <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-700">{row.commissionTable}</span> : `${row.commissionPercent}%`}</td>
                <td className="px-4 py-3 text-right font-semibold text-teal-700">{money(row.commission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Chưa có doanh số" description="Không có đơn hoàn thành của nhân viên trong khoảng thời gian này." /> : null}
      </DataPanel>
    </AdminPage>
  );
}
