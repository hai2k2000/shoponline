"use client";

import { useState } from "react";
import { Button, inputClass, ModalShell } from "@/components/admin/ui";

export type DishOptionGroupView = { id: string; name: string; multiple: boolean; options: Array<{ id: string; name: string; price: number }> };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));

/** Chọn ghi chú món (tùy chọn) và ghi chú tự do trước khi thêm món vào đơn. */
export function DishOptionPicker({ productName, basePrice, groups, withNote = true, onClose, onConfirm }: { productName: string; basePrice: number; groups: DishOptionGroupView[]; withNote?: boolean; onClose: () => void; onConfirm: (input: { optionIds: string[]; note: string | null; label: string; extra: number }) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const all = groups.flatMap((group) => group.options);
  const chosen = all.filter((option) => picked.includes(option.id));
  const extra = chosen.reduce((sum, option) => sum + option.price, 0);

  function toggle(group: DishOptionGroupView, id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      const others = group.multiple ? current : current.filter((item) => !group.options.some((option) => option.id === item));
      return [...others, id];
    });
  }

  return (
    <ModalShell title={productName} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => onConfirm({ optionIds: picked, note: note.trim() || null, label: chosen.map((option) => option.name).join(", "), extra })}>Thêm · {money(basePrice + extra)}</Button></>}>
      <div className="grid gap-4 text-sm">
        {groups.map((group) => (
          <section key={group.id} className="grid gap-2">
            <h3 className="font-semibold">{group.name} <span className="text-xs font-normal text-slate-500">{group.multiple ? "chọn nhiều" : "chọn một"}</span></h3>
            <div className="flex flex-wrap gap-2">
              {group.options.map((option) => {
                const active = picked.includes(option.id);
                return (
                  <button key={option.id} type="button" aria-pressed={active} onClick={() => toggle(group, option.id)} className={`rounded-full border px-3 py-1.5 font-semibold ${active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                    {option.name}{option.price ? ` +${money(option.price)}` : ""}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {withNote ? <label className="grid gap-1"><span className="font-semibold">Ghi chú khác</span><input className={`${inputClass} w-full`} value={note} maxLength={120} placeholder="Không hành, mang về..." onChange={(event) => setNote(event.target.value)} /></label> : null}
      </div>
    </ModalShell>
  );
}
