/** Branch select for GET filter forms; hidden when the user only has one branch. */
export function BranchSelect({ branches, value }: { branches: Array<{ id: string; name: string }>; value: string }) {
  if (branches.length < 2) return null;
  return (
    <label className="grid gap-1 text-xs font-semibold text-slate-600">Chi nhánh
      <select name="branch" defaultValue={value} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400">
        <option value="">Tất cả chi nhánh</option>
        {branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  );
}
