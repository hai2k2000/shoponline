"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, ChefHat, CheckCheck, Flame, HandPlatter, Undo2, Volume2, VolumeX } from "lucide-react";
import { CancelReasonModal, SoldOutModal, type SoldOutProduct } from "@/components/admin/DishCancel";

type Item = {
  id: string;
  productId: string;
  productName: string;
  unitName: string;
  quantity: number;
  note: string | null;
  status: string;
  source: string;
  sentAt: string;
  readyAt: string | null;
  tabId: string;
  tabCode: string;
  tableName: string;
};

const minutes = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
const timeText = (iso: string) => new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const waitTone = (value: number) => (value >= 30 ? "text-red-600" : value >= 15 ? "text-amber-600" : "text-slate-500");

function beep() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    oscillator.frequency.value = 880;
    oscillator.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.25);
  } catch {
    // Sound is optional.
  }
}

export function KitchenClient({ items, canWrite, menu }: { items: Item[]; canWrite: boolean; menu: SoldOutProduct[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ticket" | "dish">("ticket");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sound, setSound] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [returning, setReturning] = useState<Item | null>(null);
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const soldOutCount = menu.filter((product) => product.soldOut).length;
  const waiting = items.filter((item) => item.status === "SENT" || item.status === "COOKING");
  const ready = items.filter((item) => item.status === "READY");
  const seen = useRef(new Set(items.filter((item) => item.status === "SENT").map((item) => item.id)));

  useEffect(() => {
    const fresh = items.filter((item) => item.status === "SENT" && !seen.current.has(item.id));
    if (fresh.length && sound) beep();
    for (const item of fresh) seen.current.add(item.id);
  }, [items, sound]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (!busy && document.visibilityState === "visible") router.refresh();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [busy, router]);

  async function update(itemIds: string[], status: "COOKING" | "READY" | "SERVED") {
    if (busy || !canWrite || !itemIds.length) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/kitchen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemIds, status }) });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setError(data.error || "Không thể cập nhật món.");
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  async function returnDish(item: Item, input: { quantity: number; reason: string; markSoldOut: boolean }) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/kitchen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "return", itemId: item.id, ...input }) });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) setError(data.error || "Không thể trả món.");
      else setReturning(null);
    } catch {
      setError("Mất kết nối, vui lòng thử lại.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <div className="grid min-h-[calc(100vh-2rem)] grid-rows-[auto_1fr] gap-3 p-4">
      <header className="flex flex-wrap items-center gap-3">
        <ChefHat className="size-7 text-teal-700" aria-hidden />
        <h1 className="text-2xl font-bold">Màn hình bếp</h1>
        <div className="flex rounded-lg bg-slate-100 p-1 text-sm font-semibold">
          <button type="button" onClick={() => setMode("ticket")} className={`rounded-md px-3 py-1.5 ${mode === "ticket" ? "bg-white shadow-sm" : "text-slate-600"}`}>Ưu tiên theo phiếu</button>
          <button type="button" onClick={() => setMode("dish")} className={`rounded-md px-3 py-1.5 ${mode === "dish" ? "bg-white shadow-sm" : "text-slate-600"}`}>Ưu tiên theo món</button>
        </div>
        {canWrite ? (
          <button type="button" onClick={() => setSoldOutOpen(true)} className="ml-auto inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50">
            <Ban className="size-4 text-red-600" />Hết món{soldOutCount ? <span className="rounded-full bg-red-100 px-2 text-red-700">{soldOutCount}</span> : null}
          </button>
        ) : null}
        <button type="button" onClick={() => { setSound(!sound); if (!sound) beep(); }} className={`${canWrite ? "" : "ml-auto "}inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50`}>
          {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}{sound ? "Đang bật chuông" : "Bật chuông món mới"}
        </button>
        {error ? <p role="alert" className="w-full rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</p> : null}
      </header>
      <div className="grid min-h-0 gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white">
          <h2 className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 font-bold"><Flame className="size-5 text-orange-500" />Chờ chế biến <span className="rounded-full bg-orange-100 px-2 text-sm text-orange-700">{waiting.reduce((sum, item) => sum + item.quantity, 0)}</span></h2>
          <div className="flex-1 overflow-y-auto p-3">
            {mode === "ticket" ? <Tickets items={waiting} now={now} busy={busy} canWrite={canWrite} onUpdate={update} onReturn={setReturning} stage="waiting" /> : <Dishes items={waiting} now={now} busy={busy} canWrite={canWrite} onUpdate={update} />}
            {!waiting.length ? <p className="py-16 text-center text-slate-500">Không có món chờ chế biến.</p> : null}
          </div>
        </section>
        <section className="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white">
          <h2 className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 font-bold"><HandPlatter className="size-5 text-emerald-600" />Đã xong, chờ cung ứng <span className="rounded-full bg-emerald-100 px-2 text-sm text-emerald-700">{ready.reduce((sum, item) => sum + item.quantity, 0)}</span></h2>
          <div className="flex-1 overflow-y-auto p-3">
            <Tickets items={ready} now={now} busy={busy} canWrite={canWrite} onUpdate={update} stage="ready" />
            {!ready.length ? <p className="py-16 text-center text-slate-500">Chưa có món chờ mang ra.</p> : null}
          </div>
        </section>
      </div>
      {returning ? <CancelReasonModal title="Trả món" productName={`${returning.tableName}: ${returning.productName}${returning.note ? ` (${returning.note})` : ""}`} max={returning.quantity} confirmText="Trả món" withSoldOut onClose={() => setReturning(null)} onConfirm={(input) => returnDish(returning, input)} /> : null}
      {soldOutOpen ? <SoldOutModal products={menu} endpoint="/api/admin/kitchen" onClose={() => setSoldOutOpen(false)} onChanged={() => router.refresh()} /> : null}
    </div>
  );
}

type UpdateFn = (itemIds: string[], status: "COOKING" | "READY" | "SERVED") => void;

/** Phiếu báo bếp: các món của một bàn được báo cùng lúc. */
function Tickets({ items, now, busy, canWrite, onUpdate, onReturn, stage }: { items: Item[]; now: number; busy: boolean; canWrite: boolean; onUpdate: UpdateFn; onReturn?: (item: Item) => void; stage: "waiting" | "ready" }) {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = `${item.tabId}:${stage === "ready" ? "" : item.sentAt.slice(0, 16)}`;
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  return (
    <div className={`grid gap-3 ${stage === "waiting" ? "md:grid-cols-2" : ""}`}>
      {[...groups.entries()].map(([key, group]) => {
        const first = group[0];
        const waited = minutes(stage === "ready" ? first.readyAt || first.sentAt : first.sentAt, now);
        return (
          <article key={key} className="rounded-lg border border-slate-200">
            <header className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
              <strong className="flex-1 text-base">{first.tableName}</strong>
              <span className={`text-sm font-semibold ${stage === "waiting" ? waitTone(waited) : "text-slate-500"}`}>{timeText(first.sentAt)} · {waited} phút</span>
            </header>
            <ul className="divide-y divide-slate-100">
              {group.map((item) => (
                <li key={item.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="grid size-8 shrink-0 place-items-center rounded-md bg-slate-900 font-bold text-white">{item.quantity}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{item.productName} <span className="text-xs font-normal text-slate-500">{item.unitName}</span></p>
                    <p className="flex flex-wrap gap-1 text-xs">
                      {item.status === "COOKING" ? <span className="rounded bg-indigo-50 px-1.5 text-indigo-700">Đang làm</span> : null}
                      {item.source === "QR" ? <span className="rounded bg-amber-100 px-1.5 text-amber-800">QR</span> : null}
                      {item.note ? <span className="font-semibold text-red-600">{item.note}</span> : null}
                    </p>
                  </div>
                  {canWrite ? (
                    stage === "waiting" ? (
                      <div className="flex gap-1">
                        {onReturn ? <button type="button" aria-label={`Trả món ${item.productName}`} title="Trả món" disabled={busy} onClick={() => onReturn(item)} className="grid size-8 place-items-center rounded-md border border-red-200 text-red-600 hover:bg-red-50"><Undo2 className="size-4" /></button> : null}
                        {item.status === "SENT" ? <button type="button" disabled={busy} onClick={() => onUpdate([item.id], "COOKING")} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs font-semibold hover:bg-slate-50">Làm</button> : null}
                        <button type="button" aria-label={`Xong ${item.productName}`} disabled={busy} onClick={() => onUpdate([item.id], "READY")} className="grid size-8 place-items-center rounded-md bg-emerald-600 text-white hover:bg-emerald-700"><Check className="size-4" /></button>
                      </div>
                    ) : <button type="button" disabled={busy} onClick={() => onUpdate([item.id], "SERVED")} className="shrink-0 rounded-md border border-emerald-200 px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">Đã mang ra</button>
                  ) : null}
                </li>
              ))}
            </ul>
            {canWrite && group.length > 1 ? (
              <button type="button" disabled={busy} onClick={() => onUpdate(group.map((item) => item.id), stage === "waiting" ? "READY" : "SERVED")} className="flex w-full items-center justify-center gap-2 border-t border-slate-100 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                <CheckCheck className="size-4" />{stage === "waiting" ? "Xong cả phiếu" : "Mang ra cả bàn"}
              </button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

/** Gộp theo món: bếp làm một lượt cho nhiều bàn. */
function Dishes({ items, now, busy, canWrite, onUpdate }: { items: Item[]; now: number; busy: boolean; canWrite: boolean; onUpdate: UpdateFn }) {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = `${item.productId}:${item.unitName}:${item.note || ""}`;
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {[...groups.entries()].map(([key, group]) => {
        const first = group[0];
        const oldest = minutes(first.sentAt, now);
        return (
          <li key={key} className="flex items-center gap-3 px-3 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-md bg-slate-900 text-lg font-bold text-white">{group.reduce((sum, item) => sum + item.quantity, 0)}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{first.productName} <span className="text-xs font-normal text-slate-500">{first.unitName}</span>{first.note ? <span className="ml-2 text-sm font-semibold text-red-600">{first.note}</span> : null}</p>
              <p className="text-xs text-slate-500">{group.map((item) => `${item.tableName} (${item.quantity})`).join(" · ")} · <span className={waitTone(oldest)}>lâu nhất {oldest} phút</span></p>
            </div>
            {canWrite ? <button type="button" disabled={busy} onClick={() => onUpdate(group.map((item) => item.id), "READY")} className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><Check className="size-4" />Xong</button> : null}
          </li>
        );
      })}
    </ul>
  );
}
