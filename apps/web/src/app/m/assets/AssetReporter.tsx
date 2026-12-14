"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

type Asset = { id: string; code: string; name: string; group: string; roomId: string | null; buildingId: string | null; quantity: number; condition: "GOOD" | "BROKEN" | "REPAIRING" };
const LABEL = { GOOD: "Tốt", BROKEN: "Hỏng", REPAIRING: "Đang sửa" };
const TONE = { GOOD: "bg-emerald-50 text-emerald-700", BROKEN: "bg-red-50 text-red-700", REPAIRING: "bg-amber-50 text-amber-700" };

export function AssetReporter({ rooms, buildings, assets, canReport }: { rooms: { id: string; name: string; buildingId: string | null }[]; buildings: { id: string; name: string }[]; assets: Asset[]; canReport: boolean }) {
  const router = useRouter();
  // Vị trí: id phòng, hoặc "common:<tòa>" cho khu chung.
  const [place, setPlace] = useState("");
  const [open, setOpen] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const broken = assets.filter((asset) => asset.condition !== "GOOD");
  const roomName = new Map(rooms.map((room) => [room.id, room.name]));
  const buildingName = new Map(buildings.map((item) => [item.id, item.name]));
  const where = (asset: Asset) => asset.roomId ? roomName.get(asset.roomId) || "Phòng" : `Khu chung ${buildingName.get(asset.buildingId || "") || ""}`.trim();
  const shown = place ? assets.filter((asset) => (place.startsWith("common:") ? !asset.roomId && asset.buildingId === place.slice(7) : asset.roomId === place)) : [];

  async function report(asset: Asset) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/admin/room-assets/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: asset.id, note: note.trim() || null }) }).catch(() => null);
    const data = response ? ((await response.json().catch(() => ({}))) as { error?: string }) : { error: "Mất kết nối, vui lòng thử lại." };
    setBusy(false);
    if (!response?.ok) return setMessage({ ok: false, text: data.error || "Không thể báo hỏng." });
    setMessage({ ok: true, text: `Đã báo hỏng ${asset.name} (${where(asset)}). Quản lý sẽ thấy ở màn Tài sản.` });
    setOpen("");
    setNote("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      {message ? <p role="status" className={`rounded-xl p-3 text-sm font-semibold ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p> : null}
      <select aria-label="Phòng hoặc khu chung" value={place} onChange={(event) => { setPlace(event.target.value); setOpen(""); }} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold">
        <option value="">Chọn phòng hoặc khu chung…</option>
        {buildings.map((item) => <option key={item.id} value={`common:${item.id}`}>Khu chung · {item.name}</option>)}
        {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}{room.buildingId && buildings.length > 1 ? ` · ${buildingName.get(room.buildingId) || ""}` : ""}</option>)}
      </select>
      {place ? (
        <section className="grid gap-2">
          {shown.length ? shown.map((asset) => (
            <div key={asset.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{asset.name}</p>
                  <p className="text-xs text-slate-500">{asset.code} · {asset.group}{asset.quantity > 1 ? ` · SL ${asset.quantity}` : ""}</p>
                </div>
                {asset.condition === "GOOD" && canReport ? (
                  <button type="button" onClick={() => { setOpen(open === asset.id ? "" : asset.id); setNote(""); }} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-red-200 px-3 text-sm font-semibold text-red-700"><AlertTriangle className="size-4" />Báo hỏng</button>
                ) : <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${TONE[asset.condition]}`}>{LABEL[asset.condition]}</span>}
              </div>
              {open === asset.id ? (
                <div className="mt-3 grid gap-2">
                  <input autoFocus value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Hỏng thế nào? (không lạnh, chảy nước…)" aria-label="Tình trạng hỏng" className="h-11 rounded-xl border border-slate-300 px-3 text-sm" />
                  <button type="button" disabled={busy} onClick={() => void report(asset)} className="min-h-11 rounded-xl bg-red-600 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Đang gửi..." : "Gửi báo hỏng"}</button>
                </div>
              ) : null}
            </div>
          )) : <p className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-sm text-slate-500">Chưa có tài sản ở vị trí này.</p>}
        </section>
      ) : null}
      <section className="grid gap-2">
        <h2 className="text-sm font-bold text-slate-700">Đang hỏng / đang sửa ({broken.length})</h2>
        {broken.length ? broken.map((asset) => (
          <div key={asset.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="min-w-0"><p className="truncate font-semibold">{asset.name}</p><p className="text-xs text-slate-500">{where(asset)}</p></div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${TONE[asset.condition]}`}>{LABEL[asset.condition]}</span>
          </div>
        )) : <p className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-sm text-slate-500">Không có tài sản hỏng.</p>}
      </section>
    </div>
  );
}
