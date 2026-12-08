"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Columns3, Download, Filter, Search } from "lucide-react";
import { AdminPage, EmptyState, PageHeader } from "@/components/admin/ui";
import { formatChangeValue, type ActivityChange } from "@/lib/activity-log";

type Option = { value: string; label: string };
type AuditRow = {
  id: string;
  user: string;
  feature: string;
  kind: string;
  action: string;
  entityType: string;
  entityId: string | null;
  description: string | null;
  ipAddress: string | null;
  changes: ActivityChange[];
  createdAt: string;
};
type Filters = { search: string; userId: string; feature: string; kind: string; range: string; from: string; to: string };
type OptionalColumn = "kind" | "ipAddress" | "entityId";

const optionalColumns: { key: OptionalColumn; label: string }[] = [
  { key: "kind", label: "Thao tác" },
  { key: "ipAddress", label: "Địa chỉ IP" },
  { key: "entityId", label: "Mã đối tượng" },
];
const columnStorageKey = "shoponline.audit.columns";

const fieldClass = "h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-normal outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

export function AuditClient({ rows, filters, total, page, pageCount, baseQuery, allTimeQuery, users, features, kinds, ranges }: {
  rows: AuditRow[];
  filters: Filters;
  total: number;
  page: number;
  pageCount: number;
  baseQuery: string;
  allTimeQuery: string;
  users: Option[];
  features: Option[];
  kinds: Option[];
  ranges: Option[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [rangeMode, setRangeMode] = useState<"preset" | "custom">(filters.range === "custom" ? "custom" : "preset");
  const [columns, setColumns] = useState<OptionalColumn[]>(["kind"]);
  const [columnMenu, setColumnMenu] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(columnStorageKey) || "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate a saved preference once after mount
      if (Array.isArray(saved)) setColumns(saved.filter((key): key is OptionalColumn => optionalColumns.some((column) => column.key === key)));
    } catch {
      // ignore broken preference
    }
  }, []);

  function toggleColumn(key: OptionalColumn) {
    const next = columns.includes(key) ? columns.filter((item) => item !== key) : [...columns, key];
    setColumns(next);
    window.localStorage.setItem(columnStorageKey, JSON.stringify(next));
  }

  function submit() {
    formRef.current?.requestSubmit();
  }

  const shown = (key: OptionalColumn) => columns.includes(key);
  const columnCount = 4 + columns.length;
  const rangeLabel = filters.range === "custom" ? customRangeLabel(filters.from, filters.to) : ranges.find((range) => range.value === filters.range)?.label || "";

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Thiết lập / Dữ liệu" title="Lịch sử thao tác" description="Theo dõi tất cả thao tác của nhân viên trên ShopOnline: đăng nhập, thêm mới, cập nhật, xóa, xuất file." />

      <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <form ref={formRef} method="get" action="/admin/audit" className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Filter className="size-4" />Bộ lọc</div>

          <FilterField label="Nội dung">
            <span className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input name="search" defaultValue={filters.search} placeholder="Nhập từ khóa" aria-label="Tìm kiếm nội dung thao tác" className={`${fieldClass} pl-9`} />
            </span>
          </FilterField>

          <FilterField label="Nhân viên">
            <select name="user" defaultValue={filters.userId} onChange={submit} className={fieldClass}>
              <option value="">Tất cả nhân viên</option>
              {users.map((user) => <option key={user.value} value={user.value}>{user.label}</option>)}
            </select>
          </FilterField>

          <FilterField label="Chức năng">
            <select name="feature" defaultValue={filters.feature} onChange={submit} className={fieldClass}>
              <option value="">Tất cả chức năng</option>
              {features.map((feature) => <option key={feature.value} value={feature.value}>{feature.label}</option>)}
            </select>
          </FilterField>

          <FilterField label="Thao tác">
            <select name="kind" defaultValue={filters.kind} onChange={submit} className={fieldClass}>
              <option value="">Tất cả thao tác</option>
              {kinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
            </select>
          </FilterField>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-xs font-semibold text-slate-700">Thời gian</legend>
            <label className="flex items-center gap-2">
              <input type="radio" checked={rangeMode === "preset"} onChange={() => setRangeMode("preset")} className="size-4 accent-teal-700" aria-label="Chọn nhanh" />
              <select name={rangeMode === "preset" ? "range" : undefined} defaultValue={filters.range === "custom" ? "today" : filters.range} disabled={rangeMode !== "preset"} onChange={submit} className={fieldClass}>
                {ranges.map((range) => <option key={range.value} value={range.value}>{range.label}</option>)}
              </select>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" checked={rangeMode === "custom"} onChange={() => setRangeMode("custom")} className="mt-2.5 size-4 accent-teal-700" aria-label="Lựa chọn khác" />
              <span className="grid w-full gap-2">
                {rangeMode === "custom" ? <input type="hidden" name="range" value="custom" /> : null}
                <input type="date" name="from" defaultValue={filters.from} disabled={rangeMode !== "custom"} className={fieldClass} aria-label="Từ ngày" />
                <input type="date" name="to" defaultValue={filters.to} disabled={rangeMode !== "custom"} className={fieldClass} aria-label="Đến ngày" />
              </span>
            </label>
          </fieldset>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <a href="/admin/audit" className="text-sm font-semibold text-teal-700 hover:underline">Đặt lại</a>
            <button type="submit" className="inline-flex min-h-9 items-center rounded-md bg-gradient-to-r from-teal-700 via-cyan-600 to-teal-400 px-4 text-sm font-semibold text-white shadow-sm">Lọc</button>
          </div>
        </form>

        <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <p className="text-sm text-slate-600"><strong className="text-slate-900">{total.toLocaleString("vi-VN")}</strong> thao tác · {rangeLabel}</p>
            <div className="relative flex items-center gap-2">
              <a href={`/api/admin/audit/export?${baseQuery}`} className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"><Download className="size-4" />Xuất file CSV</a>
              <button type="button" onClick={() => setColumnMenu((open) => !open)} className="inline-flex size-9 items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50" aria-label="Chọn cột hiển thị" aria-expanded={columnMenu}><Columns3 className="size-4" /></button>
              {columnMenu ? (
                <div className="absolute right-0 top-11 z-20 grid w-52 gap-1 rounded-lg border border-slate-200 bg-white p-2 text-sm shadow-lg">
                  {["Nhân viên", "Tính năng", "Thời gian", "Chi tiết"].map((label) => <label key={label} className="flex items-center gap-2 rounded px-2 py-1.5 text-slate-400"><input type="checkbox" checked disabled className="size-4" />{label}</label>)}
                  {optionalColumns.map((column) => <label key={column.key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50"><input type="checkbox" checked={shown(column.key)} onChange={() => toggleColumn(column.key)} className="size-4 accent-teal-700" />{column.label}</label>)}
                </div>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-100 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nhân viên</th>
                  <th className="px-4 py-3 font-semibold">Tính năng</th>
                  {shown("kind") ? <th className="px-4 py-3 font-semibold">Thao tác</th> : null}
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                  <th className="px-4 py-3 font-semibold">Chi tiết</th>
                  {shown("ipAddress") ? <th className="px-4 py-3 font-semibold">Địa chỉ IP</th> : null}
                  {shown("entityId") ? <th className="px-4 py-3 font-semibold">Mã đối tượng</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const open = expanded === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr onClick={() => setExpanded(open ? null : row.id)} className={`cursor-pointer border-t border-slate-100 align-top ${open ? "bg-blue-50/60" : "hover:bg-slate-50"}`} aria-expanded={open}>
                        <td className="px-4 py-3 font-medium">{row.user}</td>
                        <td className="px-4 py-3">{row.feature}</td>
                        {shown("kind") ? <td className="px-4 py-3 whitespace-nowrap">{row.kind}</td> : null}
                        <td className="px-4 py-3 whitespace-nowrap">{dateText(row.createdAt)}</td>
                        <td className="px-4 py-3"><span className="line-clamp-2">{row.description || row.action}</span>{row.changes.length ? <span className="mt-0.5 block text-xs text-slate-500">{row.changes.length} trường thay đổi</span> : null}</td>
                        {shown("ipAddress") ? <td className="px-4 py-3 font-mono text-xs text-slate-500">{row.ipAddress || "-"}</td> : null}
                        {shown("entityId") ? <td className="px-4 py-3 font-mono text-xs text-slate-500">{row.entityId || "-"}</td> : null}
                      </tr>
                      {open ? (
                        <tr className="border-t border-blue-100 bg-white">
                          <td colSpan={columnCount} className="px-4 pb-4 pt-2">
                            <AuditDetail row={row} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!rows.length ? (
            <div>
              <EmptyState title={`Không có thao tác phù hợp${filters.range === "all" ? "" : ` trong ${rangeLabel.toLowerCase()}`}`} description="Thử đổi bộ lọc hoặc từ khóa tìm kiếm." />
              {filters.range !== "all" ? <div className="-mt-6 pb-10 text-center"><a href={`/admin/audit?${allTimeQuery}`} className="inline-flex min-h-9 items-center rounded-md bg-teal-700 px-4 text-sm font-semibold text-white">Lọc toàn thời gian</a></div> : null}
            </div>
          ) : null}

          {pageCount > 1 ? (
            <nav className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm" aria-label="Phân trang">
              <span className="font-semibold text-slate-600">Trang {page} / {pageCount}</span>
              <div className="flex gap-2">
                <PageLink href={page > 1 ? `/admin/audit?${baseQuery}&page=${page - 1}` : null} label="Trang trước"><ChevronLeft className="size-4" /></PageLink>
                <PageLink href={page < pageCount ? `/admin/audit?${baseQuery}&page=${page + 1}` : null} label="Trang sau"><ChevronRight className="size-4" /></PageLink>
              </div>
            </nav>
          ) : null}
        </section>
      </div>
    </AdminPage>
  );
}

function AuditDetail({ row }: { row: AuditRow }) {
  return (
    <div className="grid gap-3 rounded-lg border border-blue-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">Chi tiết</h3>
      <p className="text-sm text-slate-700">{row.description || row.action}</p>
      {row.changes.length ? (
        <ul className="grid gap-1 text-sm">
          {row.changes.map((change) => (
            <li key={change.field} className="flex flex-wrap gap-x-2">
              <span className="font-semibold text-slate-700">{change.label}:</span>
              <span className="text-slate-500 line-through decoration-slate-300">{formatChangeValue(change.from)}</span>
              <span aria-hidden className="text-slate-400">→</span>
              <span className="font-medium text-slate-900">{formatChangeValue(change.to)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="grid gap-x-6 gap-y-1 text-xs text-slate-500 sm:grid-cols-2">
        <div><dt className="inline font-semibold">Thao tác: </dt><dd className="inline">{row.kind} ({row.action})</dd></div>
        <div><dt className="inline font-semibold">Địa chỉ IP: </dt><dd className="inline font-mono">{row.ipAddress || "-"}</dd></div>
        <div><dt className="inline font-semibold">Đối tượng: </dt><dd className="inline">{row.entityType}</dd></div>
        <div><dt className="inline font-semibold">Mã: </dt><dd className="inline break-all font-mono">{row.entityId || "-"}</dd></div>
      </dl>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-xs font-semibold text-slate-700"><span>{label}</span>{children}</label>;
}

function PageLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  const className = "inline-flex size-9 items-center justify-center rounded-lg border border-slate-300 bg-white";
  return href ? <a href={href} className={`${className} hover:bg-slate-50`} aria-label={label}>{children}</a> : <span className={`${className} opacity-50`} aria-label={label} aria-disabled>{children}</span>;
}

function dateText(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}

function customRangeLabel(from: string, to: string) {
  const format = (value: string) => value.split("-").reverse().join("/");
  if (from && to) return `${format(from)} - ${format(to)}`;
  if (from) return `Từ ${format(from)}`;
  if (to) return `Đến ${format(to)}`;
  return "Toàn thời gian";
}
