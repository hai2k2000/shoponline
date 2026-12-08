"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { DataPanel, EmptyState, SearchField } from "@/components/admin/ui";

export type ReportColumn = { label: string; kind?: "text" | "int" | "money" };
export type ReportCell = string | number;

const format = (value: ReportCell, kind: ReportColumn["kind"]) => {
  if (kind === "money" || kind === "int") return new Intl.NumberFormat("vi-VN").format(Math.round(Number(value) || 0));
  return String(value);
};

/** Read-only report table with text search, totals row and CSV export (Excel-friendly, UTF-8 BOM). */
export function ReportTable({ title, columns, rows, totals, fileName, searchable = false, emptyText, strongRows = [], indentRows = [] }: {
  title: string;
  columns: ReportColumn[];
  rows: ReportCell[][];
  totals?: ReportCell[];
  fileName: string;
  searchable?: boolean;
  emptyText: string;
  strongRows?: number[];
  indentRows?: number[];
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const visible = rows.map((row, index) => ({ row, index })).filter(({ row }) => !term || row.some((cell) => typeof cell === "string" && cell.toLowerCase().includes(term)));

  function exportCsv() {
    const lines = [columns.map((column) => column.label), ...visible.map(({ row }) => row), ...(totals ? [totals] : [])];
    const csv = lines.map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <DataPanel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {searchable ? <div className="w-64"><SearchField value={query} onChange={setQuery} placeholder="Tên hoặc mã hàng" /></div> : null}
          <button type="button" onClick={exportCsv} className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50"><Download className="size-4" />Xuất file</button>
        </div>
      </div>
      <div className="max-h-[640px] overflow-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
            <tr>{columns.map((column) => <th key={column.label} className={`px-4 py-3 font-semibold ${column.kind && column.kind !== "text" ? "text-right" : ""}`}>{column.label}</th>)}</tr>
          </thead>
          <tbody>
            {totals && visible.length ? (
              <tr className="border-t border-slate-200 bg-amber-50/60 font-semibold">{totals.map((cell, index) => <td key={index} className={`px-4 py-3 ${columns[index]?.kind && columns[index].kind !== "text" ? "text-right" : ""}`}>{format(cell, columns[index]?.kind)}</td>)}</tr>
            ) : null}
            {visible.map(({ row, index }) => (
              <tr key={index} className={`border-t border-slate-100 ${strongRows.includes(index) ? "bg-slate-50 font-semibold" : ""}`}>
                {row.map((cell, cellIndex) => {
                  const kind = columns[cellIndex]?.kind;
                  const numeric = kind && kind !== "text";
                  const negative = numeric && Number(cell) < 0;
                  return <td key={cellIndex} className={`px-4 py-2.5 ${numeric ? "text-right tabular-nums" : ""} ${negative ? "text-red-700" : ""} ${cellIndex === 0 && indentRows.includes(index) ? "pl-10 text-slate-600" : ""}`}>{format(cell, kind)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Không có dữ liệu" description={emptyText} /> : null}
      </div>
    </DataPanel>
  );
}
