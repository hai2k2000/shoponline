"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Ban, BellRing, Minus, Plus, Printer, Search, Users, X } from "lucide-react";
import { printHref } from "@/lib/print-templates";
import { EMPTY_SPLIT, SplitPaymentFields, splitSummary, type SplitMethod } from "@/components/admin/SplitPayment";
import { Button, inputClass, ModalShell } from "@/components/admin/ui";
import { DishOptionPicker, type DishOptionGroupView } from "@/components/admin/DishOptionPicker";
import { surchargeAmount, type SurchargeView } from "@/lib/surcharge";
import { CancelReasonModal, SoldOutModal } from "@/components/admin/DishCancel";

type Item = { id: string; productId: string; productName: string; unitName: string; quantity: number; price: number; options: string | null; note: string | null; kitchenStatus: string; source: string; cancelReason: string | null; cancelSource: string | null };
type Tab = { id: string; code: string; deposit: number; guests: number; note: string | null; openedAt: string; items: Item[] };
type Table = { id: string; name: string; areaId: string | null; seats: number; tab: Tab | null; reservation?: { at: string; name: string; guests: number } | null };
type Product = { id: string; name: string; sku: string; price: number; unit: string; thumbnail: string | null; categoryName: string; units: Array<{ id: string; name: string; price: number }>; optionGroups: DishOptionGroupView[]; soldOut: boolean };
type Sale = { orderId: string; orderCode: string; tableName: string; total: number; prepaid: number; depositRefund: number; paid: number; change: number; subtotal: number; discount: number };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const KITCHEN: Record<string, { label: string; className: string }> = {
  PENDING: { label: "Chưa báo bếp", className: "bg-amber-50 text-amber-700" },
  SENT: { label: "Đã báo bếp", className: "bg-sky-50 text-sky-700" },
  COOKING: { label: "Đang làm", className: "bg-indigo-50 text-indigo-700" },
  READY: { label: "Chờ cung ứng", className: "bg-emerald-50 text-emerald-700" },
  SERVED: { label: "Đã phục vụ", className: "bg-slate-100 text-slate-600" },
  CANCELLED: { label: "Đã hủy", className: "bg-red-50 text-red-600 line-through" },
};

function minutesSince(iso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
}

async function postTab(body: unknown) {
  const response = await fetch("/api/admin/pos/tables", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string; tabId?: string; sale?: Sale };
  return response.ok ? { error: null, data } : { error: data.error || "Không thể lưu phiếu gọi món.", data };
}

export function TablePosClient({ areas, tables, products, canWrite, surcharges = [] }: { areas: Array<{ id: string; name: string }>; tables: Table[]; products: Product[]; canWrite: boolean; surcharges?: SurchargeView[] }) {
  const router = useRouter();
  const [view, setView] = useState<"tables" | "menu">("tables");
  const [occupancy, setOccupancy] = useState("");
  const [area, setArea] = useState("");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"pay" | "move" | null>(null);
  const [picking, setPicking] = useState<Product | null>(null);
  const [cancelling, setCancelling] = useState<Item | null>(null);
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const soldOutCount = products.filter((product) => product.soldOut).length;
  const [sale, setSale] = useState<Sale | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const selected = tables.find((table) => table.id === selectedId) || null;
  const tab = selected?.tab || null;
  const activeItems = (tab?.items || []).filter((item) => item.kitchenStatus !== "CANCELLED");
  const total = activeItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const pendingCount = (tab?.items || []).filter((item) => item.kitchenStatus === "PENDING").length;
  const categories = useMemo(() => [...new Set(products.map((product) => product.categoryName))].sort((a, b) => a.localeCompare(b, "vi")), [products]);
  const term = search.trim().toLowerCase();
  const menu = products.filter((product) => (!category || product.categoryName === category) && (!term || product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term)));
  const shownTables = tables.filter((table) => (!area || table.areaId === area) && (!occupancy || (occupancy === "busy" ? table.tab : !table.tab)));
  const busyCount = tables.filter((table) => table.tab).length;

  // Keep the floor plan fresh (orders from other cashiers, QR orders, kitchen progress).
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (!modal && !cancelling && !soldOutOpen && !busy && document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [busy, modal, cancelling, soldOutOpen, router]);

  async function run(body: Record<string, unknown>) {
    if (busy) return null;
    setBusy(true);
    setError("");
    const result = await postTab(body).catch(() => ({ error: "Mất kết nối, vui lòng thử lại.", data: {} as { tabId?: string; sale?: Sale } }));
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return null;
    }
    router.refresh();
    return result.data;
  }

  async function addProduct(product: Product, picked: { optionIds: string[]; note: string | null } | null = null) {
    if (!selected || !canWrite) return setError("Chọn bàn trước khi gọi món.");
    if (!picked && product.optionGroups.length) return setPicking(product);
    const line = { productId: product.id, unitId: null, quantity: 1, note: picked?.note || null, optionIds: picked?.optionIds || [] };
    if (tab) await run({ action: "addItems", tabId: tab.id, items: [line] });
    else await run({ action: "open", tableId: selected.id, guests: 1, items: [line] });
  }

  function chooseTable(table: Table) {
    setSelectedId(table.id);
    setError("");
    if (!table.tab && canWrite) setView("menu");
  }

  async function cancelTab() {
    if (!tab || !selected) return;
    const reason = window.prompt(`Hủy phiếu ${selected.name}? Món đã báo bếp sẽ bị hủy. Nhập lý do (có thể để trống):`, "");
    if (reason === null) return;
    await run({ action: "cancel", tabId: tab.id, reason: reason.trim() || null });
  }

  return (
    <div className="grid min-h-[calc(100vh-2rem)] gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
          <h1 className="mr-2 text-lg font-bold">Thu ngân phòng bàn</h1>
          <div className="flex rounded-lg bg-slate-100 p-1 text-sm font-semibold">
            <button type="button" onClick={() => setView("tables")} className={`rounded-md px-3 py-1.5 ${view === "tables" ? "bg-white shadow-sm" : "text-slate-600"}`}>Phòng bàn</button>
            <button type="button" onClick={() => setView("menu")} className={`rounded-md px-3 py-1.5 ${view === "menu" ? "bg-white shadow-sm" : "text-slate-600"}`}>Thực đơn</button>
          </div>
          {canWrite ? (
            <button type="button" onClick={() => setSoldOutOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-semibold hover:bg-slate-50">
              <Ban className="size-4 text-red-600" />Hết món{soldOutCount ? <span className="rounded-full bg-red-100 px-1.5 text-xs text-red-700">{soldOutCount}</span> : null}
            </button>
          ) : null}
          {view === "tables" ? (
            <div className="ml-auto flex flex-wrap gap-1 text-sm">
              {[["", `Tất cả (${tables.length})`], ["busy", `Sử dụng (${busyCount})`], ["free", `Còn trống (${tables.length - busyCount})`]].map(([value, label]) => (
                <button key={value} type="button" onClick={() => setOccupancy(value)} className={`rounded-full border px-3 py-1 ${occupancy === value ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200"}`}>{label}</button>
              ))}
            </div>
          ) : (
            <label className="relative ml-auto block w-full max-w-xs">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input className={`${inputClass} w-full pl-9`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm món" aria-label="Tìm kiếm món" />
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-1 border-b border-slate-100 px-3 py-2 text-sm">
          {view === "tables"
            ? [["", "Tất cả khu vực"], ...areas.map((item) => [item.id, item.name])].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setArea(value)} className={`rounded-md px-3 py-1 ${area === value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>{label}</button>
            ))
            : [["", "Tất cả"], ...categories.map((name) => [name, name])].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setCategory(value)} className={`rounded-md px-3 py-1 ${category === value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>{label}</button>
            ))}
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {view === "tables" ? (
            shownTables.length ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
                {shownTables.map((table) => {
                  const tableTotal = (table.tab?.items || []).filter((item) => item.kitchenStatus !== "CANCELLED").reduce((sum, item) => sum + item.price * item.quantity, 0);
                  const qrNew = (table.tab?.items || []).some((item) => item.source === "QR" && item.kitchenStatus === "PENDING");
                  return (
                    <button
                      key={table.id}
                      type="button"
                      onClick={() => chooseTable(table)}
                      className={`relative flex aspect-square flex-col items-center justify-center rounded-xl border-2 p-2 text-center transition ${table.id === selectedId ? "border-blue-500 ring-2 ring-blue-200" : "border-transparent"} ${table.tab ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                    >
                      {qrNew ? <span className="absolute right-1.5 top-1.5 rounded bg-amber-400 px-1 text-[10px] font-bold text-slate-900">QR</span> : null}
                      {table.reservation ? <span title={`${table.reservation.name}, ${table.reservation.guests} khách`} className="absolute left-1.5 top-1.5 rounded bg-violet-600 px-1 text-[10px] font-bold text-white">Đặt {new Date(table.reservation.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" })}</span> : null}
                      <strong className="text-base">{table.name}</strong>
                      {table.tab ? (
                        <>
                          <span className="text-xs opacity-90">{minutesSince(table.tab.openedAt, now)}</span>
                          <span className="mt-1 text-sm font-semibold">{money(tableTotal)}</span>
                        </>
                      ) : <span className="text-xs text-slate-500">{table.seats} ghế</span>}
                    </button>
                  );
                })}
              </div>
            ) : <p className="py-16 text-center text-slate-500">Chưa có phòng/bàn. Thêm ở Bán hàng › Phòng bàn.</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
              {menu.map((product) => (
                <button key={product.id} type="button" disabled={busy || !canWrite || product.soldOut} onClick={() => void addProduct(product)} className="relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left hover:border-blue-400 disabled:opacity-60">
                  {product.soldOut ? <span className="absolute right-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">Hết món</span> : null}
                  <span className="grid aspect-[4/3] place-items-center bg-slate-50 text-2xl font-bold text-slate-300">
                    {/* eslint-disable-next-line @next/next/no-img-element -- product thumbnails are arbitrary URLs */}
                    {product.thumbnail ? <img src={product.thumbnail} alt="" className="size-full object-cover" /> : product.name.slice(0, 1)}
                  </span>
                  <span className="line-clamp-2 px-2 pt-2 text-sm font-semibold">{product.name}</span>
                  <span className="px-2 pb-2 text-sm text-blue-700">{money(product.price)}</span>
                </button>
              ))}
              {!menu.length ? <p className="col-span-full py-16 text-center text-slate-500">Không có món phù hợp.</p> : null}
            </div>
          )}
        </div>
      </section>

      <aside className="flex min-h-[480px] flex-col rounded-xl border border-slate-200 bg-white">
        {selected ? (
          <>
            <div className="flex items-center gap-2 border-b border-slate-200 p-3">
              <div className="flex-1">
                <h2 className="text-lg font-bold">{selected.name}</h2>
                <p className="text-xs text-slate-500">{tab ? `${tab.code} · vào lúc ${new Date(tab.openedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" })} · ${minutesSince(tab.openedAt, now)}` : "Bàn trống. Chọn món ở Thực đơn để mở bàn."}</p>
              </div>
              {tab ? <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs"><Users className="size-3.5" />{tab.guests}</span> : null}
              <button type="button" aria-label="Bỏ chọn bàn" onClick={() => setSelectedId(null)} className="grid size-8 place-items-center rounded hover:bg-slate-100"><X className="size-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {(tab?.items || []).map((item) => {
                const status = KITCHEN[item.kitchenStatus] || KITCHEN.PENDING;
                const cancelled = item.kitchenStatus === "CANCELLED";
                return (
                  <div key={item.id} className={`border-b border-slate-100 px-3 py-2 text-sm ${cancelled ? "opacity-60" : ""}`}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className={`font-semibold ${cancelled ? "line-through" : ""}`}>{item.productName} <span className="font-normal text-slate-500">({item.unitName})</span></p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs">
                          <span className={`rounded px-1.5 py-0.5 ${status.className}`}>{status.label}</span>
                          {item.source === "QR" ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Khách gọi QR</span> : null}
                          {item.options ? <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-800">{item.options}</span> : null}
                          {item.note ? <span className="text-slate-500">{item.note}</span> : null}
                        </p>
                        {cancelled && item.cancelReason ? <p className="mt-0.5 text-xs font-semibold text-red-600">{item.cancelSource === "KITCHEN" ? "Bếp trả món" : "Lý do hủy"}: {item.cancelReason}</p> : null}
                      </div>
                      {!cancelled && canWrite ? (
                        <div className="flex items-center gap-1">
                          <button type="button" aria-label={`Giảm ${item.productName}`} disabled={busy} onClick={() => {
                            if (item.kitchenStatus !== "PENDING") return setCancelling(item);
                            void run({ action: "updateItem", itemId: item.id, quantity: item.quantity - 1, note: item.note });
                          }} className="grid size-7 place-items-center rounded border border-slate-200 hover:bg-slate-50"><Minus className="size-3.5" /></button>
                          <span className="w-7 text-center font-semibold">{item.quantity}</span>
                          <button type="button" aria-label={`Tăng ${item.productName}`} disabled={busy || item.kitchenStatus !== "PENDING"} onClick={() => void run({ action: "updateItem", itemId: item.id, quantity: item.quantity + 1, note: item.note })} className="grid size-7 place-items-center rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40"><Plus className="size-3.5" /></button>
                        </div>
                      ) : <span className="w-7 text-center">{item.quantity}</span>}
                      <span className="w-24 text-right font-semibold">{money(item.price * item.quantity)}</span>
                    </div>
                    {!cancelled && canWrite && item.kitchenStatus === "PENDING" ? (
                      <button type="button" className="mt-1 text-xs text-blue-700 hover:underline" onClick={() => {
                        const note = window.prompt(`Ghi chú cho ${item.productName} (ít đá, không hành...)`, item.note || "");
                        if (note !== null) void run({ action: "updateItem", itemId: item.id, quantity: item.quantity, note: note.trim() || null });
                      }}>{item.note ? "Sửa ghi chú" : "Thêm ghi chú"}</button>
                    ) : null}
                  </div>
                );
              })}
              {tab && !tab.items.length ? <p className="p-6 text-center text-sm text-slate-500">Chưa có món. Chọn món ở Thực đơn.</p> : null}
            </div>
            {error ? <p role="alert" className="mx-3 mb-2 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p> : null}
            <div className="border-t border-slate-200 p-3">
              <div className="mb-3 flex items-baseline justify-between"><span className="text-slate-600">Tổng tiền ({activeItems.reduce((sum, item) => sum + item.quantity, 0)} món)</span><strong className="text-xl">{money(total)}</strong></div>
              {tab && canWrite ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" disabled={busy || !pendingCount} onClick={() => void run({ action: "sendKitchen", tabId: tab.id })}><BellRing className="mr-2 size-4" />Báo bếp{pendingCount ? ` (${pendingCount})` : ""}</Button>
                  <Button variant="outline" disabled={busy} onClick={() => setModal("move")}><ArrowLeftRight className="mr-2 size-4" />Chuyển, gộp bàn</Button>
                  <Button variant="outline" disabled={busy || !activeItems.length} onClick={() => window.open(printHref("TAB_BILL", tab.id), "_blank", "noopener")}><Printer className="mr-2 size-4" />In tạm tính</Button>
                  <Button variant="outline" tone="red" disabled={busy} onClick={() => void cancelTab()}>Hủy bàn</Button>
                  <div className="col-span-2 grid"><Button disabled={busy || !activeItems.length} onClick={() => setModal("pay")}>Thanh toán</Button></div>
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className="grid flex-1 place-items-center p-6 text-center text-slate-500">
            <div>
              <p className="font-semibold text-slate-700">Chọn một bàn</p>
              <p className="mt-1 text-sm">Bàn màu xanh đang có khách. Bấm bàn trống rồi chọn món để mở bàn.</p>
            </div>
          </div>
        )}
      </aside>

      {modal === "move" && tab && selected ? (
        <ModalShell title={`Chuyển, gộp ${selected.name}`} onClose={() => setModal(null)} width="max-w-2xl">
          <p className="mb-3 text-sm text-slate-600">Chọn bàn trống để chuyển. Chọn bàn đang có khách để gộp món vào bàn đó.</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2">
            {tables.filter((table) => table.id !== selected.id).map((table) => (
              <button key={table.id} type="button" disabled={busy} onClick={async () => {
                if (table.tab && !confirm(`Gộp ${selected.name} vào ${table.name}?`)) return;
                const data = await run({ action: "move", tabId: tab.id, toTableId: table.id });
                if (data) {
                  setModal(null);
                  setSelectedId(table.id);
                }
              }} className={`rounded-lg border px-2 py-3 text-sm font-semibold ${table.tab ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 hover:bg-slate-50"}`}>
                {table.name}<span className="block text-xs font-normal">{table.tab ? "Gộp vào" : "Trống"}</span>
              </button>
            ))}
          </div>
          {error ? <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p> : null}
        </ModalShell>
      ) : null}

      {modal === "pay" && tab && selected ? (
        <PayModal
          tableName={selected.name}
          total={total}
          deposit={tab.deposit}
          surcharges={surcharges}
          busy={busy}
          error={error}
          onClose={() => setModal(null)}
          onPay={async (payment) => {
            const data = await run({ action: "pay", tabId: tab.id, ...payment });
            if (data?.sale) {
              setModal(null);
              setSelectedId(null);
              setView("tables");
              setSale(data.sale);
            }
          }}
        />
      ) : null}

      {cancelling ? (
        <CancelReasonModal
          title="Hủy món đã báo bếp"
          productName={`${cancelling.productName}${cancelling.options ? ` (${cancelling.options})` : ""}`}
          max={cancelling.quantity}
          initialQuantity={1}
          confirmText="Hủy món"
          onClose={() => setCancelling(null)}
          onConfirm={async (input) => {
            const item = cancelling;
            setCancelling(null);
            await run({ action: "updateItem", itemId: item.id, quantity: item.quantity - input.quantity, note: item.note, reason: input.reason });
          }}
        />
      ) : null}

      {soldOutOpen ? <SoldOutModal products={products.map((product) => ({ id: product.id, name: product.name, category: product.categoryName || null, soldOut: product.soldOut }))} endpoint="/api/admin/pos/tables" onClose={() => setSoldOutOpen(false)} onChanged={() => router.refresh()} /> : null}

      {picking ? (
        <DishOptionPicker
          productName={picking.name}
          basePrice={picking.price}
          groups={picking.optionGroups}
          onClose={() => setPicking(null)}
          onConfirm={(picked) => { const product = picking; setPicking(null); void addProduct(product, picked); }}
        />
      ) : null}

      {sale ? (
        <ModalShell title={`Đã thanh toán ${sale.tableName}`} onClose={() => setSale(null)} width="max-w-sm" footer={<><Button variant="outline" onClick={() => window.open(printHref("ORDER", sale.orderId), "_blank", "noopener")}><Printer className="mr-2 size-4" />In hóa đơn</Button><Button onClick={() => setSale(null)}>Xong</Button></>}>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-500">Đơn hàng</dt><dd className="text-right font-mono font-semibold">{sale.orderCode}</dd>
            <dt className="text-slate-500">Tiền hàng</dt><dd className="text-right">{money(sale.subtotal)}</dd>
            <dt className="text-slate-500">Giảm giá</dt><dd className="text-right">{money(sale.discount)}</dd>
            <dt className="font-semibold">Tổng hóa đơn</dt><dd className="text-right text-lg font-bold">{money(sale.total)}</dd>
            {sale.prepaid ? <><dt className="text-slate-500">Trừ tiền cọc</dt><dd className="text-right">−{money(sale.prepaid)}</dd><dt className="text-slate-500">Khách trả thêm</dt><dd className="text-right font-semibold">{money(sale.paid)}</dd></> : null}
            {sale.depositRefund ? <><dt className="font-semibold text-amber-700">Hoàn cọc dư cho khách</dt><dd className="text-right font-semibold text-amber-700">{money(sale.depositRefund)}</dd></> : null}
            <dt className="text-slate-500">Tiền thừa trả khách</dt><dd className="text-right">{money(sale.change)}</dd>
          </dl>
        </ModalShell>
      ) : null}
    </div>
  );
}

function PayModal({ tableName, total, deposit, surcharges, busy, error, onClose, onPay }: { tableName: string; total: number; deposit: number; surcharges: SurchargeView[]; busy: boolean; error: string; onClose: () => void; onPay: (payment: { discount: number; paymentMethod: string; cashReceived: number | null; reference: string | null; surchargeIds: string[]; splits: Array<{ method: SplitMethod; amount: number }> | null }) => void }) {
  const [discount, setDiscount] = useState("0");
  const [surchargeIds, setSurchargeIds] = useState(() => surcharges.filter((item) => item.autoApply).map((item) => item.id));
  const [method, setMethod] = useState("CASH");
  const [cash, setCash] = useState("");
  const [reference, setReference] = useState("");
  const [parts, setParts] = useState(EMPTY_SPLIT);
  const discountValue = Math.min(total, Number(discount.replace(/\D/g, "")) || 0);
  const feeLines = surcharges.filter((item) => surchargeIds.includes(item.id)).map((item) => ({ id: item.id, amount: surchargeAmount(item, total - discountValue) }));
  const billTotal = total - discountValue + feeLines.reduce((sum, item) => sum + item.amount, 0);
  const prepaid = Math.min(deposit, billTotal);
  const due = billTotal - prepaid;
  const cashValue = cash ? Number(cash.replace(/\D/g, "")) || 0 : due;
  const split = method === "SPLIT" ? splitSummary(parts, due) : null;
  const quick = [due, Math.ceil(due / 50_000) * 50_000, Math.ceil(due / 100_000) * 100_000, Math.ceil(due / 500_000) * 500_000].filter((value, index, list) => value > 0 && list.indexOf(value) === index);

  return (
    <ModalShell
      title={`Thanh toán ${tableName}`}
      onClose={onClose}
      width="max-w-md"
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button disabled={busy || (method === "CASH" && due > 0 && cashValue < due) || Boolean(split?.error)} onClick={() => onPay(split ? { discount: discountValue, paymentMethod: split.splits[0].method, cashReceived: null, reference: reference.trim() || null, surchargeIds, splits: split.splits } : { discount: discountValue, paymentMethod: method, cashReceived: method === "CASH" ? cashValue : null, reference: reference.trim() || null, surchargeIds, splits: null })}>{busy ? "Đang thanh toán..." : "Thanh toán"}</Button></>}
    >
      <div className="grid gap-3 text-sm">
        <div className="flex justify-between"><span>Tổng tiền hàng</span><strong>{money(total)}</strong></div>
        <label className="flex items-center justify-between gap-3">Giảm giá<input inputMode="numeric" className={`${inputClass} w-36 text-right`} value={money(Number(discount.replace(/\D/g, "")) || 0)} onChange={(event) => setDiscount(event.target.value)} /></label>
        {surcharges.map((item) => {
          const fee = feeLines.find((line) => line.id === item.id);
          return (
            <label key={item.id} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2"><input type="checkbox" checked={surchargeIds.includes(item.id)} onChange={(event) => setSurchargeIds((current) => (event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id)))} />{item.name}{item.kind === "PERCENT" ? ` ${item.value}%` : ""}</span>
              <span>{fee ? `+${money(fee.amount)}` : ""}</span>
            </label>
          );
        })}
        {deposit ? (
          <>
            <div className="flex justify-between"><span>Tổng hóa đơn</span><strong>{money(billTotal)}</strong></div>
            <div className="flex justify-between text-violet-700"><span>Trừ tiền cọc đặt bàn</span><strong>−{money(prepaid)}</strong></div>
            {deposit > billTotal ? <p className="rounded-md bg-amber-50 px-3 py-2 font-semibold text-amber-800">Cọc dư {money(deposit - billTotal)}: hệ thống lập phiếu chi hoàn lại cho khách.</p> : null}
          </>
        ) : null}
        <div className="flex justify-between text-base"><span className="font-semibold">Khách cần trả</span><strong className="text-blue-700">{money(due)}</strong></div>
        <div className="flex gap-2">
          {[["CASH", "Tiền mặt"], ["TRANSFER", "Chuyển khoản"], ["CARD", "Thẻ"], ["SPLIT", "Chia"]].map(([value, label]) => (
            <button key={value} type="button" onClick={() => setMethod(value)} className={`flex-1 rounded-lg border px-2 py-2 font-semibold ${method === value ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200"}`}>{label}</button>
          ))}
        </div>
        {split ? <SplitPaymentFields parts={parts} onChange={setParts} due={due} inputClass={inputClass} /> : null}
        {method === "SPLIT" ? null : method === "CASH" ? (
          <>
            <label className="flex items-center justify-between gap-3">Khách đưa<input inputMode="numeric" className={`${inputClass} w-36 text-right`} value={cash ? money(cashValue) : ""} placeholder={money(due)} onChange={(event) => setCash(event.target.value)} /></label>
            <div className="flex flex-wrap gap-2">{quick.map((value) => <button key={value} type="button" onClick={() => setCash(String(value))} className="rounded-full border border-slate-200 px-3 py-1 hover:bg-slate-50">{money(value)}</button>)}</div>
            <div className="flex justify-between"><span>Tiền thừa trả khách</span><strong>{money(Math.max(0, cashValue - due))}</strong></div>
          </>
        ) : (
          <label className="flex items-center justify-between gap-3">Mã giao dịch<input className={`${inputClass} w-44`} value={reference} maxLength={80} onChange={(event) => setReference(event.target.value)} /></label>
        )}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
