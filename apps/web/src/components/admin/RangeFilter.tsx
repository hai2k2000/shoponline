/** Server-driven date range filter (GET form): preset + optional custom from/to, plus extra hidden/select fields. */
export function RangeFilter({ ranges, range, from, to, children }: { ranges: Array<{ value: string; label: string }>; range: string; from: string; to: string; children?: React.ReactNode }) {
  const field = "h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400";
  return (
    <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <label className="grid gap-1 text-xs font-semibold text-slate-600">Thời gian
        <select name="range" defaultValue={range} className={field}>{ranges.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
      </label>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">Từ ngày (tùy chọn)<input type="date" name="from" defaultValue={from} className={field} /></label>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">Đến ngày<input type="date" name="to" defaultValue={to} className={field} /></label>
      {children}
      <button type="submit" className="h-10 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">Xem</button>
    </form>
  );
}
