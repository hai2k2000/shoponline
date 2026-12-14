"use client";

import { usePathname, useRouter } from "next/navigation";

/** Chọn tòa cho màn mobile; giữ trong đường dẫn (?b=) để thanh điều hướng mang theo. */
export function BuildingPicker({ buildings, value }: { buildings: { id: string; name: string }[]; value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  if (!buildings.length) return null;
  return (
    <select aria-label="Tòa nhà" value={value} onChange={(event) => router.push(event.target.value ? `${pathname}?b=${event.target.value}` : pathname)} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold">
      <option value="">Tất cả tòa nhà</option>
      {buildings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  );
}
