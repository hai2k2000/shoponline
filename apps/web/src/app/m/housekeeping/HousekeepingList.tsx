"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Sparkles } from "lucide-react";

type Room = { id: string; name: string; place: string; dirty: boolean; staying: boolean };

export function HousekeepingList({ rooms, canWrite }: { rooms: Room[]; canWrite: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const dirty = rooms.filter((room) => room.dirty);

  async function markClean(room: Room) {
    if (busy) return;
    setBusy(room.id);
    setError("");
    const response = await fetch("/api/admin/room-bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "setClean", roomId: room.id, clean: true }) }).catch(() => null);
    const data = response ? ((await response.json().catch(() => ({}))) as { error?: string }) : { error: "Mất kết nối, vui lòng thử lại." };
    setBusy("");
    if (!response?.ok) setError(data.error || "Không thể cập nhật phòng.");
    else router.refresh();
  }

  return (
    <div className="grid gap-3">
      {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <p className="text-sm text-slate-600">{dirty.length ? `${dirty.length} phòng chưa dọn · ${rooms.length - dirty.length} phòng sạch` : `Tất cả ${rooms.length} phòng đã sạch.`}</p>
      {dirty.map((room) => (
        <div key={room.id} className="flex items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3">
          <div className="min-w-0">
            <p className="font-semibold">{room.name}</p>
            <p className="truncate text-xs text-slate-500">{room.place || "—"}{room.staying ? " · đang có khách" : ""}</p>
          </div>
          {canWrite ? (
            <button type="button" disabled={busy === room.id} onClick={() => void markClean(room)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
              <Sparkles className="size-4" />{busy === room.id ? "Đang lưu..." : "Đã dọn"}
            </button>
          ) : null}
        </div>
      ))}
      {!dirty.length ? <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-500"><CheckCircle2 className="size-8 text-emerald-600" />Không còn phòng chưa dọn.</div> : null}
    </div>
  );
}
