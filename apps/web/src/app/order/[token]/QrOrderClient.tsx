"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingBag, X } from "lucide-react";
import { submitQrOrderAction } from "./actions";

type OptionGroup = { id: string; name: string; multiple: boolean; options: Array<{ id: string; name: string; price: number }> };
type Product = { id: string; name: string; price: number; listPrice: number; unit: string; thumbnail: string | null; description: string | null; categoryName: string; optionGroups: OptionGroup[] };
type CartLine = { productId: string; optionIds: string[]; label: string; extra: number; quantity: number; note: string };
type Ordered = { id: string; name: string; quantity: number; price: number; status: string; note: string | null };

const money = (value: number) => `${new Intl.NumberFormat("vi-VN").format(Math.round(value || 0))}đ`;
const STATUS: Record<string, string> = { PENDING: "Chờ xác nhận", SENT: "Đã gửi bếp", COOKING: "Đang làm", READY: "Sắp mang ra", SERVED: "Đã phục vụ" };

export function QrOrderClient({ token, storeName, tableName, areaName, products, ordered }: { token: string; storeName: string; tableName: string; areaName: string | null; products: Product[]; ordered: Ordered[] }) {
  const router = useRouter();
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Map<string, CartLine>>(() => new Map());
  const [picking, setPicking] = useState<Product | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const categories = useMemo(() => [...new Set(products.map((product) => product.categoryName))].sort((a, b) => a.localeCompare(b, "vi")), [products]);
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const term = search.trim().toLowerCase();
  const visible = products.filter((product) => (!category || product.categoryName === category) && (!term || product.name.toLowerCase().includes(term)));
  const lines = [...cart.entries()].map(([key, line]) => ({ key, product: byId.get(line.productId)!, ...line })).filter((line) => line.product);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce((sum, line) => sum + line.quantity * (line.product.price + line.extra), 0);
  const countOf = (productId: string) => lines.filter((line) => line.productId === productId).reduce((sum, line) => sum + line.quantity, 0);
  const orderedTotal = ordered.reduce((sum, item) => sum + item.quantity * item.price, 0);

  /** key = món + tùy chọn đã chọn; mỗi tổ hợp tùy chọn là một dòng riêng. */
  function change(key: string, delta: number, init?: Omit<CartLine, "quantity" | "note">) {
    setCart((current) => {
      const next = new Map(current);
      const line = next.get(key) || (init ? { ...init, quantity: 0, note: "" } : null);
      if (!line) return current;
      const quantity = Math.min(20, line.quantity + delta);
      if (quantity <= 0) next.delete(key);
      else next.set(key, { ...line, quantity });
      return next;
    });
  }

  function addPlain(product: Product, delta: number) {
    if (product.optionGroups.length && delta > 0) return setPicking(product);
    change(product.id, delta, { productId: product.id, optionIds: [], label: "", extra: 0 });
  }

  function setNote(id: string, note: string) {
    setCart((current) => {
      const next = new Map(current);
      const line = next.get(id);
      if (line) next.set(id, { ...line, note });
      return next;
    });
  }

  function submit() {
    if (!lines.length || pending) return;
    setMessage(null);
    startTransition(async () => {
      const result = await submitQrOrderAction({ token, items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity, note: line.note.trim() || null, optionIds: line.optionIds })) }).catch(() => ({ ok: false as const, error: "Mất kết nối, vui lòng thử lại." }));
      if (result.ok) {
        setCart(new Map());
        setShowCart(false);
        setMessage({ tone: "ok", text: "Đã gửi món. Nhân viên sẽ xác nhận và báo bếp ngay." });
        router.refresh();
      } else setMessage({ tone: "error", text: result.error });
    });
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl bg-slate-50 pb-28">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">{storeName}</p>
        <h1 className="text-xl font-bold">{tableName}{areaName ? <span className="ml-2 text-sm font-normal text-slate-500">{areaName}</span> : null}</h1>
        <input className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-teal-500" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm món" aria-label="Tìm món" />
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 text-sm">
          {["", ...categories].map((name) => (
            <button key={name || "all"} type="button" onClick={() => setCategory(name)} className={`shrink-0 rounded-full px-3 py-1.5 font-semibold ${category === name ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700"}`}>{name || "Tất cả"}</button>
          ))}
        </div>
      </header>

      {message && !(showCart && message.tone === "error") ? <p role={message.tone === "error" ? "alert" : "status"} className={`mx-4 mt-3 rounded-lg px-4 py-3 text-sm font-semibold ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p> : null}

      {ordered.length ? (
        <section className="mx-4 mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <h2 className="mb-2 font-bold">Món bàn đã gọi</h2>
          <ul className="grid gap-1 text-sm">
            {ordered.map((item) => (
              <li key={item.id} className="flex justify-between gap-2">
                <span>{item.quantity} × {item.name}{item.note ? <span className="text-slate-500"> ({item.note})</span> : null}</span>
                <span className="shrink-0 text-slate-500">{STATUS[item.status] || ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-sm font-semibold"><span>Tạm tính</span><span>{money(orderedTotal)}</span></p>
        </section>
      ) : null}

      <ul className="mt-3 grid gap-2 px-4">
        {visible.map((product) => {
          const quantity = countOf(product.id);
          const simple = !product.optionGroups.length;
          return (
            <li key={product.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-2xl font-bold text-slate-300">
                {/* eslint-disable-next-line @next/next/no-img-element -- product thumbnails are arbitrary URLs */}
                {product.thumbnail ? <img src={product.thumbnail} alt="" className="size-full object-cover" /> : product.name.slice(0, 1)}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="font-semibold">{product.name}</p>
                {product.description ? <p className="line-clamp-2 text-xs text-slate-500">{product.description}</p> : null}
                <div className="mt-auto flex items-center justify-between pt-1">
                  <p className="font-semibold text-teal-700">{money(product.price)}{product.listPrice > product.price ? <span className="ml-1 text-xs font-normal text-slate-400 line-through">{money(product.listPrice)}</span> : null}</p>
                  {quantity && simple ? (
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label={`Bớt ${product.name}`} onClick={() => addPlain(product, -1)} className="grid size-8 place-items-center rounded-full border border-slate-300"><Minus className="size-4" /></button>
                      <span className="w-5 text-center font-bold">{quantity}</span>
                      <button type="button" aria-label={`Thêm ${product.name}`} onClick={() => addPlain(product, 1)} className="grid size-8 place-items-center rounded-full bg-teal-700 text-white"><Plus className="size-4" /></button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {quantity ? <span className="rounded-full bg-teal-50 px-2 text-sm font-bold text-teal-800">{quantity}</span> : null}
                      <button type="button" aria-label={`Chọn ${product.name}`} onClick={() => addPlain(product, 1)} className="grid size-8 place-items-center rounded-full bg-teal-700 text-white"><Plus className="size-4" /></button>
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
        {!visible.length ? <li className="py-12 text-center text-slate-500">Không có món phù hợp.</li> : null}
      </ul>

      {count ? (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-2xl p-3">
          <button type="button" onClick={() => setShowCart(true)} className="flex w-full items-center gap-3 rounded-xl bg-teal-700 px-4 py-3 text-white shadow-lg">
            <ShoppingBag className="size-5" />
            <span className="flex-1 text-left font-semibold">{count} món đã chọn</span>
            <span className="font-bold">{money(total)}</span>
          </button>
        </div>
      ) : null}

      {showCart ? (
        <div className="fixed inset-0 z-30 flex items-end bg-slate-950/40" role="dialog" aria-modal="true" aria-label="Món đã chọn">
          <div className="mx-auto max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Món đã chọn</h2>
              <button type="button" aria-label="Đóng" onClick={() => setShowCart(false)} className="grid size-9 place-items-center rounded-full hover:bg-slate-100"><X className="size-5" /></button>
            </div>
            <ul className="grid gap-3">
              {lines.map((line) => (
                <li key={line.key} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center gap-2">
                    <p className="flex-1 font-semibold">{line.product.name}{line.label ? <span className="block text-xs font-normal text-teal-800">{line.label}</span> : null}</p>
                    <button type="button" aria-label={`Bớt ${line.product.name}`} onClick={() => change(line.key, -1)} className="grid size-8 place-items-center rounded-full border border-slate-300"><Minus className="size-4" /></button>
                    <span className="w-5 text-center font-bold">{line.quantity}</span>
                    <button type="button" aria-label={`Thêm ${line.product.name}`} onClick={() => change(line.key, 1)} className="grid size-8 place-items-center rounded-full bg-teal-700 text-white"><Plus className="size-4" /></button>
                  </div>
                  <input className="mt-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" value={line.note} maxLength={120} onChange={(event) => setNote(line.key, event.target.value)} placeholder="Ghi chú: ít đá, không hành..." aria-label={`Ghi chú ${line.product.name}`} />
                </li>
              ))}
            </ul>
            <p className="mt-4 flex justify-between text-base font-bold"><span>Tạm tính</span><span>{money(total)}</span></p>
            {message?.tone === "error" ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{message.text}</p> : null}
            <button type="button" disabled={pending} onClick={submit} className="mt-4 w-full rounded-xl bg-teal-700 py-3 text-base font-bold text-white disabled:opacity-60">{pending ? "Đang gửi..." : "Gửi món"}</button>
            <p className="mt-2 text-center text-xs text-slate-500">Thanh toán tại quầy hoặc với nhân viên khi dùng xong.</p>
          </div>
        </div>
      ) : null}
      {picking ? (
        <OptionSheet
          product={picking}
          onClose={() => setPicking(null)}
          onAdd={(picked) => {
            const optionIds = [...picked.optionIds].sort();
            change(`${picking.id}|${optionIds.join(",")}`, 1, { productId: picking.id, optionIds, label: picked.label, extra: picked.extra });
            setPicking(null);
          }}
        />
      ) : null}
    </main>
  );
}

function OptionSheet({ product, onClose, onAdd }: { product: Product; onClose: () => void; onAdd: (picked: { optionIds: string[]; label: string; extra: number }) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = product.optionGroups.flatMap((group) => group.options).filter((option) => picked.includes(option.id));
  const extra = chosen.reduce((sum, option) => sum + option.price, 0);
  function toggle(group: OptionGroup, id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      return [...(group.multiple ? current : current.filter((item) => !group.options.some((option) => option.id === item))), id];
    });
  }
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-slate-950/40" role="dialog" aria-modal="true" aria-label={`Tùy chọn ${product.name}`}>
      <div className="mx-auto max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{product.name}</h2>
          <button type="button" aria-label="Đóng" onClick={onClose} className="grid size-9 place-items-center rounded-full hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        {product.optionGroups.map((group) => (
          <section key={group.id} className="mb-4">
            <h3 className="mb-2 font-semibold">{group.name} <span className="text-xs font-normal text-slate-500">{group.multiple ? "chọn nhiều" : "chọn một"}</span></h3>
            <div className="flex flex-wrap gap-2">
              {group.options.map((option) => {
                const active = picked.includes(option.id);
                return <button key={option.id} type="button" aria-pressed={active} onClick={() => toggle(group, option.id)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${active ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white"}`}>{option.name}{option.price ? ` +${money(option.price)}` : ""}</button>;
              })}
            </div>
          </section>
        ))}
        <button type="button" onClick={() => onAdd({ optionIds: picked, label: chosen.map((option) => (option.price ? `${option.name} +${money(option.price)}` : option.name)).join(", "), extra })} className="w-full rounded-xl bg-teal-700 py-3 text-base font-bold text-white">Thêm vào giỏ · {money(product.price + extra)}</button>
      </div>
    </div>
  );
}
