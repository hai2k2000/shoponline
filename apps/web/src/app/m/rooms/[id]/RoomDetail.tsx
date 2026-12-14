"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, Minus, Plus, Printer, Search, Trash2, Wallet, XCircle } from "lucide-react";
import { printHref } from "@/lib/print-templates";
import { checkoutCharge, estimateStay, STAY_TYPE_LABELS, type RoomPrices, type StayType } from "@/lib/room-pricing";

type RoomType = RoomPrices & { id: string; name: string; maxAdults: number };
type Item = { id: string; productName: string; unitName: string; quantity: number; price: number };
type Booking = { id: string; code: string; status: string; customerName: string; phone: string | null; stayType: StayType; checkInAt: string; checkOutAt: string; checkedInAt: string | null; adults: number; children: number; deposit: number; items: Item[] };
type Product = { id: string; name: string; unit: string; price: number };
type Receipt = { orderId: string; orderCode: string; total: number; paid: number; debt: number; change: number; depositRefund: number };

const HOUR = 3_600_000;
const METHODS = [["CASH", "Tiền mặt"], ["TRANSFER", "Chuyển khoản"], ["CARD", "Thẻ"]] as const;
type Method = (typeof METHODS)[number][0];
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
/** "YYYY-MM-DDTHH:mm" giờ Việt Nam cho ô datetime-local. */
const local = (time: number) => new Date(time + 7 * HOUR).toISOString().slice(0, 16);
const fromLocal = (value: string) => new Date(`${value}:00+07:00`);
const when = (iso: string) => { const value = local(Date.parse(iso)); return `${value.slice(11, 16)} ${value.slice(8, 10)}/${value.slice(5, 7)}`; };
/** Giờ trả mặc định: ngày đêm 12:00 hôm sau, buổi +4 giờ, giờ +2 giờ. */
function defaultCheckOut(stayType: StayType, now: number) {
  if (stayType === "NIGHT") return `${local(now + 24 * HOUR).slice(0, 10)}T12:00`;
  return local(now + (stayType === "SESSION" ? 4 : 2) * HOUR);
}
const field = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm";
const secondary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-800";
const primary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-base font-semibold text-white disabled:opacity-60";

async function post(body: unknown) {
  const response = await fetch("/api/admin/room-bookings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return { error: "Mất kết nối, vui lòng thử lại." };
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  return response.ok ? { data } : { error: data.error || "Không thể lưu." };
}

export function RoomDetail({ room, type, booking, products, canWrite, back }: { room: { id: string; dirty: boolean }; type: RoomType; booking: Booking | null; products: Product[]; canWrite: boolean; back: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [cancelling, setCancelling] = useState(false);

  async function run(body: unknown) {
    if (busy) return null;
    setBusy(true);
    setError("");
    const result = await post(body);
    setBusy(false);
    if (result.error) setError(result.error);
    return result.error ? null : result.data!;
  }

  if (receipt) {
    return (
      <section className="grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <h2 className="text-lg font-bold text-emerald-900">Đã trả phòng</h2>
        <p className="text-sm">Hóa đơn <b>{receipt.orderCode}</b> · tổng {money(receipt.total)} đ</p>
        <p className="text-sm">Đã thu {money(receipt.paid)} đ{receipt.change ? ` · trả lại khách ${money(receipt.change)} đ` : ""}{receipt.debt ? ` · còn nợ ${money(receipt.debt)} đ` : ""}{receipt.depositRefund ? ` · hoàn cọc ${money(receipt.depositRefund)} đ` : ""}</p>
        <p className="text-sm text-emerald-800">Phòng chuyển sang chưa dọn.</p>
        <a href={printHref("ORDER", receipt.orderId)} target="_blank" rel="noopener" className={secondary}><Printer className="size-5" />In hóa đơn</a>
        <Link href={back} className={primary}>Về danh sách phòng</Link>
      </section>
    );
  }

  const errorBox = error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p> : null;
  if (!canWrite) return <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-600">{booking ? `${booking.customerName} · ${booking.status === "CHECKED_IN" ? "đang ở" : "sắp nhận"}` : "Phòng trống."} Bạn chỉ có quyền xem.</p>;
  if (!booking) return <WalkIn room={room} type={type} busy={busy} errorBox={errorBox} run={run} onDone={() => router.refresh()} />;
  if (booking.status === "BOOKED") {
    if (cancelling) return <Cancel booking={booking} busy={busy} errorBox={errorBox} run={run} onBack={() => { setCancelling(false); setError(""); }} onDone={() => router.push(back)} />;
    return (
      <section className="grid gap-3 rounded-xl border border-blue-200 bg-white p-4">
        <p className="text-xs font-semibold text-blue-700">Đặt phòng {booking.code} · sắp nhận</p>
        <p className="text-lg font-bold">{booking.customerName}</p>
        <p className="text-sm text-slate-600">{STAY_TYPE_LABELS[booking.stayType]} · {when(booking.checkInAt)} → {when(booking.checkOutAt)} · {booking.adults} lớn{booking.children ? `, ${booking.children} trẻ` : ""}</p>
        {booking.phone ? <a href={`tel:${booking.phone}`} className="text-sm font-semibold text-teal-700">Gọi {booking.phone}</a> : null}
        {booking.deposit ? <p className="text-sm">Đã cọc {money(booking.deposit)} đ</p> : null}
        {room.dirty ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Phòng đang chưa dọn.</p> : null}
        {errorBox}
        <button type="button" disabled={busy} className={primary} onClick={async () => { if (await run({ action: "checkIn", id: booking.id, roomId: room.id })) router.refresh(); }}><LogIn className="size-5" />{busy ? "Đang lưu..." : "Nhận phòng"}</button>
        <button type="button" disabled={busy} className={`${secondary} text-red-700`} onClick={() => { setCancelling(true); setError(""); }}><XCircle className="size-5" />Hủy đặt phòng</button>
      </section>
    );
  }
  return <Stay booking={booking} type={type} products={products} busy={busy} errorBox={errorBox} run={run} onChanged={() => router.refresh()} onReceipt={setReceipt} />;
}

type Run = (body: unknown) => Promise<Record<string, unknown> | null>;

function Cancel({ booking, busy, errorBox, run, onBack, onDone }: { booking: Booking; busy: boolean; errorBox: ReactNode; run: Run; onBack: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<"cancel" | "noShow">("cancel");
  const [reason, setReason] = useState("");
  const [deposit, setDeposit] = useState<"REFUND" | "FORFEIT">("REFUND");
  const choice = (active: boolean) => `min-h-11 rounded-xl border text-sm font-semibold ${active ? "border-red-600 bg-red-50 text-red-800" : "border-slate-300"}`;

  async function save() {
    const depositText = booking.deposit ? (deposit === "REFUND" ? `, hoàn cọc ${money(booking.deposit)} đ` : ", giữ cọc") : "";
    if (!confirm(`${kind === "cancel" ? "Hủy" : "Ghi khách không đến cho"} đặt phòng ${booking.code}${depositText}?`)) return;
    if (await run({ action: kind, id: booking.id, reason: reason.trim() || null, deposit: booking.deposit ? deposit : null })) onDone();
  }

  return (
    <section className="grid gap-3 rounded-xl border border-red-200 bg-white p-4">
      <h2 className="font-bold">Hủy đặt phòng {booking.code}</h2>
      <p className="text-sm text-slate-600">{booking.customerName} · {when(booking.checkInAt)} → {when(booking.checkOutAt)}. Phòng được trả lại để nhận khách khác.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={kind === "cancel"} onClick={() => setKind("cancel")} className={choice(kind === "cancel")}>Khách hủy</button>
        <button type="button" aria-pressed={kind === "noShow"} onClick={() => setKind("noShow")} className={choice(kind === "noShow")}>Khách không đến</button>
      </div>
      <label className="grid gap-1 text-sm font-semibold">Ghi chú<input className={field} value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} autoComplete="off" /></label>
      {booking.deposit ? (
        <div className="grid gap-1 text-sm font-semibold">Tiền cọc {money(booking.deposit)} đ
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={deposit === "REFUND"} onClick={() => setDeposit("REFUND")} className={choice(deposit === "REFUND")}>Hoàn cọc</button>
            <button type="button" aria-pressed={deposit === "FORFEIT"} onClick={() => setDeposit("FORFEIT")} className={choice(deposit === "FORFEIT")}>Giữ cọc</button>
          </div>
        </div>
      ) : null}
      {errorBox}
      <button type="button" disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-base font-semibold text-white disabled:opacity-60" onClick={() => void save()}><XCircle className="size-5" />{busy ? "Đang lưu..." : "Xác nhận hủy"}</button>
      <button type="button" disabled={busy} className={secondary} onClick={onBack}>Quay lại</button>
    </section>
  );
}

function WalkIn({ room, type, busy, errorBox, run, onDone }: { room: { id: string; dirty: boolean }; type: RoomType; busy: boolean; errorBox: ReactNode; run: Run; onDone: () => void }) {
  const [now] = useState(() => Date.now());
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [stayType, setStayType] = useState<StayType>(type.priceNight > 0 ? "NIGHT" : type.priceHour > 0 ? "HOUR" : "SESSION");
  const [checkOut, setCheckOut] = useState(() => defaultCheckOut(stayType, now));
  const [adults, setAdults] = useState(Math.max(1, type.standardAdults));
  const available = (["NIGHT", "SESSION", "HOUR"] as const).filter((value) => (value === "NIGHT" ? type.priceNight : value === "SESSION" ? type.priceSession : type.priceHour) > 0);
  const end = checkOut ? fromLocal(checkOut) : null;
  const estimate = end && end.getTime() > now ? estimateStay(type, stayType, new Date(now), end, adults, 0) : null;

  async function save() {
    if (!end) return;
    const saved = await run({ action: "save", id: null, customerName: name.trim(), phone: phone.trim() || null, channel: "Khách đến trực tiếp", roomTypeId: type.id, roomId: room.id, stayType, checkInAt: new Date().toISOString(), checkOutAt: end.toISOString(), adults, children: 0, note: null });
    if (!saved) return;
    // Nhận phòng lỗi (vd. phòng chưa dọn) thì đặt phòng vẫn còn, màn hình hiện nút "Nhận phòng" kèm lỗi.
    await run({ action: "checkIn", id: saved.id, roomId: room.id });
    onDone();
  }

  return (
    <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Nhận khách vào phòng</h2>
      {room.dirty ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Phòng đang chưa dọn.</p> : null}
      <label className="grid gap-1 text-sm font-semibold">Tên khách *<input className={field} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} autoComplete="off" /></label>
      <label className="grid gap-1 text-sm font-semibold">Số điện thoại *<input className={field} value={phone} maxLength={20} inputMode="tel" onChange={(event) => setPhone(event.target.value)} autoComplete="off" /></label>
      <div className="grid gap-1 text-sm font-semibold">Hình thức
        <div className="grid grid-cols-3 gap-2">
          {available.map((value) => (
            <button key={value} type="button" aria-pressed={stayType === value} onClick={() => { setStayType(value); setCheckOut(defaultCheckOut(value, Date.now())); }} className={`min-h-11 rounded-xl border text-sm font-semibold ${stayType === value ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-300"}`}>{STAY_TYPE_LABELS[value]}</button>
          ))}
        </div>
      </div>
      <label className="grid gap-1 text-sm font-semibold">Giờ trả phòng dự kiến<input className={field} type="datetime-local" value={checkOut} onChange={(event) => setCheckOut(event.target.value)} /></label>
      <div className="flex items-center justify-between text-sm font-semibold">Người lớn
        <span className="flex items-center gap-3">
          <button type="button" aria-label="Bớt người lớn" onClick={() => setAdults(Math.max(1, adults - 1))} className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-300"><Minus className="size-4" /></button>
          <span className="w-6 text-center text-base">{adults}</span>
          <button type="button" aria-label="Thêm người lớn" onClick={() => setAdults(Math.min(type.maxAdults || 50, adults + 1))} className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-300"><Plus className="size-4" /></button>
        </span>
      </div>
      {estimate ? <p className="rounded-xl bg-slate-50 p-3 text-sm">Dự kiến <b>{money(estimate.total)} đ</b> · {estimate.priceText}{estimate.extra ? ` + phụ thu ${money(estimate.extra)}` : ""}</p> : <p className="text-sm text-red-700">Giờ trả phòng phải sau hiện tại.</p>}
      {errorBox}
      <button type="button" disabled={busy || !estimate || !name.trim() || !phone.trim()} className={primary} onClick={() => void save()}><LogIn className="size-5" />{busy ? "Đang lưu..." : "Nhận phòng ngay"}</button>
    </section>
  );
}

function Stay({ booking, type, products, busy, errorBox, run, onChanged, onReceipt }: { booking: Booking; type: RoomType; products: Product[]; busy: boolean; errorBox: ReactNode; run: Run; onChanged: () => void; onReceipt: (receipt: Receipt) => void }) {
  const [term, setTerm] = useState("");
  const [method, setMethod] = useState<Method>("CASH");
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<Record<Method, string>>({ CASH: "", TRANSFER: "", CARD: "" });
  const [paid, setPaid] = useState("");
  const [discount, setDiscount] = useState("");
  const [now] = useState(() => Date.now());
  const lowered = term.trim().toLowerCase();
  const matches = lowered ? products.filter((product) => product.name.toLowerCase().includes(lowered)).slice(0, 6) : [];
  const charge = checkoutCharge(type, { stayType: booking.stayType, checkInAt: new Date(booking.checkInAt), checkOutAt: new Date(booking.checkOutAt), checkedInAt: booking.checkedInAt ? new Date(booking.checkedInAt) : null, adults: booking.adults, children: booking.children }, new Date(now));
  const services = booking.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountValue = Math.max(0, Math.round(Number(discount) || 0));
  const total = Math.max(0, charge.total + services - discountValue);
  const due = Math.max(0, total - booking.deposit);
  const splits = METHODS.map(([value]) => ({ method: value, amount: Math.max(0, Math.round(Number(parts[value]) || 0)) })).filter((part) => part.amount > 0);
  const splitSum = splits.reduce((sum, part) => sum + part.amount, 0);
  const splitError = !split ? "" : splits.length < 2 ? "Nhập số tiền cho ít nhất 2 hình thức." : splitSum > due ? `Tổng ${money(splitSum)} đ vượt số cần thu.` : "";

  async function add(product: Product) {
    if (await run({ action: "addItem", id: booking.id, productId: product.id, unitId: null, quantity: 1 })) { setTerm(""); onChanged(); }
  }
  async function remove(item: Item) {
    if (confirm(`Bỏ ${item.productName} khỏi phòng?`) && (await run({ action: "removeItem", itemId: item.id }))) onChanged();
  }
  async function checkOut() {
    if (split) {
      if (splitError) return;
      const text = splits.map((part) => `${METHODS.find(([value]) => value === part.method)![1].toLowerCase()} ${money(part.amount)} đ`).join(" + ");
      if (!confirm(`Trả phòng, thu ${text}${splitSum < due ? `, còn thiếu ${money(due - splitSum)} đ (ghi nợ)` : ""}?`)) return;
      const result = await run({ action: "checkOut", id: booking.id, paymentMethod: splits[0].method, discount: discountValue, amountPaid: null, cashReceived: null, splits, reference: null });
      if (result) onReceipt(result as unknown as Receipt);
      return;
    }
    // Để trống hoặc đưa đủ: thu đủ (máy chủ tính lại số cần thu); tiền mặt đưa dư thì trả lại; đưa thiếu thì ghi phần đã trả.
    const given = paid.trim() === "" ? null : Math.max(0, Math.round(Number(paid) || 0));
    const short = given !== null && given < due;
    const label = method === "CASH" ? "tiền mặt" : method === "TRANSFER" ? "chuyển khoản" : "thẻ";
    if (!confirm(short ? `Trả phòng, khách trả ${money(given)} đ (${label}), còn thiếu ${money(due - given)} đ?` : `Trả phòng và thu đủ ${money(due)} đ (${label})?`)) return;
    const result = await run({ action: "checkOut", id: booking.id, paymentMethod: method, discount: discountValue, amountPaid: short ? given : null, cashReceived: !short && method === "CASH" ? given : null, reference: null });
    if (result) onReceipt(result as unknown as Receipt);
  }

  return (
    <div className="grid gap-4">
      <section className="grid gap-1 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <p className="text-xs font-semibold text-emerald-800">Đang ở · {booking.code}</p>
        <p className="text-lg font-bold">{booking.customerName}</p>
        <p className="text-sm text-slate-700">{STAY_TYPE_LABELS[booking.stayType]} · nhận {when(booking.checkedInAt || booking.checkInAt)} · trả {when(booking.checkOutAt)}</p>
        {booking.phone ? <a href={`tel:${booking.phone}`} className="text-sm font-semibold text-teal-700">Gọi {booking.phone}</a> : null}
      </section>

      <section className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold">Dịch vụ, minibar ({booking.items.length})</h2>
        {booking.items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">{item.productName} × {item.quantity}</span>
            <span className="flex shrink-0 items-center gap-2">{money(item.price * item.quantity)}<button type="button" aria-label={`Bỏ ${item.productName}`} onClick={() => void remove(item)} className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 text-red-700"><Trash2 className="size-4" /></button></span>
          </div>
        ))}
        <label className="relative mt-1 block">
          <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" />
          <input className={`${field} pl-9`} value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Tìm nước, mì, giặt ủi…" aria-label="Tìm dịch vụ, hàng hóa" />
        </label>
        {matches.map((product) => (
          <button key={product.id} type="button" disabled={busy} onClick={() => void add(product)} className="flex min-h-11 items-center justify-between rounded-xl border border-slate-200 px-3 text-left text-sm disabled:opacity-60">
            <span className="min-w-0 truncate">{product.name}</span><span className="flex shrink-0 items-center gap-1 font-semibold text-teal-700">{money(product.price)}<Plus className="size-4" /></span>
          </button>
        ))}
      </section>

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold">Trả phòng</h2>
        <div className="grid gap-1 text-sm">
          <p className="flex justify-between"><span>Tiền phòng ({charge.priceText})</span><b>{money(charge.total - charge.lateFee)}</b></p>
          {charge.lateFee ? <p className="flex justify-between text-amber-700"><span>Trả trễ {charge.lateHours} giờ</span><b>{money(charge.lateFee)}</b></p> : null}
          <p className="flex justify-between"><span>Dịch vụ</span><b>{money(services)}</b></p>
          {discountValue ? <p className="flex justify-between text-emerald-700"><span>Giảm giá</span><b>−{money(discountValue)}</b></p> : null}
          {booking.deposit ? <p className="flex justify-between text-emerald-700"><span>Trừ cọc</span><b>−{money(booking.deposit)}</b></p> : null}
          <p className="flex justify-between border-t border-slate-100 pt-2 text-base"><span>Cần thu</span><b>{money(due)} đ</b></p>
        </div>
        <label className="grid gap-1 text-sm font-semibold">Giảm giá (đ)<input className={field} type="number" min={0} inputMode="numeric" value={discount} placeholder="0" onChange={(event) => setDiscount(event.target.value)} /></label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="size-5 accent-teal-700" checked={split} onChange={(event) => setSplit(event.target.checked)} />Chia thanh toán (nhiều hình thức)</label>
        {split ? (
          <div className="grid gap-2">
            {METHODS.map(([value, label]) => (
              <label key={value} className="grid grid-cols-[7rem_1fr] items-center gap-2 text-sm font-semibold">{label}<input className={field} type="number" min={0} inputMode="numeric" value={parts[value]} placeholder="0" onChange={(event) => setParts({ ...parts, [value]: event.target.value })} /></label>
            ))}
            <p className={`text-sm ${splitError ? "text-red-700" : "text-slate-600"}`}>{splitError || `Đã nhập ${money(splitSum)} đ${splitSum < due ? ` · còn thiếu ${money(due - splitSum)} đ (ghi nợ)` : " · đủ"}`}</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={method === value} onClick={() => setMethod(value)} className={`min-h-11 rounded-xl border text-sm font-semibold ${method === value ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-300"}`}>{label}</button>
              ))}
            </div>
            <label className="grid gap-1 text-sm font-semibold">{method === "CASH" ? "Khách đưa (đ), để trống nếu đưa đủ" : "Khách trả (đ), để trống nếu trả đủ"}<input className={field} type="number" min={0} inputMode="numeric" value={paid} placeholder={String(due)} onChange={(event) => setPaid(event.target.value)} /></label>
          </>
        )}
        {errorBox}
        <button type="button" disabled={busy || Boolean(splitError)} className={primary} onClick={() => void checkOut()}><Wallet className="size-5" />{busy ? "Đang lưu..." : "Trả phòng & thu tiền"}</button>
      </section>
    </div>
  );
}
