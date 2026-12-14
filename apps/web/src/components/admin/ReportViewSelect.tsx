/** Extra select for report GET forms ("Mối quan tâm" / "Hiển thị theo"). */
export function ReportViewSelect({ label, name = "view", value, options }: { label: string; name?: string; value: string; options: Array<{ value: string; label: string }> }) {
  return (
    <label className="grid min-w-0 max-w-full grid-cols-1 gap-1 text-xs font-semibold text-slate-600">{label}
      <select name={name} defaultValue={value} className="h-10 max-w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400">
        {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    </label>
  );
}
