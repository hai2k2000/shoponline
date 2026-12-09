"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, Pagination, SearchField, SelectField, StatCard, StatusBadge, type Tone } from "@/components/admin/ui";

type Item = { name: string; sku: string | null; unitName: string; quantity: number; base: number; price: number; total: number; reserved: number };
type Row = {
  id: string;
  code: string;
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  total: number;
  discount: number;
  deposit: number;
  depositFund: "CASH" | "BANK" | null;
  depositStatus: string;
  expectedAt: string | null;
  overdue: boolean;
  note: string | null;
  cancelReason: string | null;
  invoiceCode: string | null;
  mergedInto: string | null;
  createdBy: string | null;
  createdAt: string;
  items: Item[];
};
type Modal = { mode: "detail"; id: string } | { mode: "deposit"; id: string } | { mode: "cancel"; id: string } | null;

const STATUS: Record<Row["status"], { label: string; tone: Tone }> = { OPEN: { label: "Đang giữ hàng", tone: "blue" }, COMPLETED: { label: "Đã lập hóa đơn", tone: "emerald" }, CANCELLED: { label: "Đã hủy", tone: "slate" } };
const DEPOSIT: Record<string, string> = { HELD: "Đang giữ cọc", APPLIED: "Đã trừ vào hóa đơn", REFUNDED: "Đã hoàn cọc", FORFEITED: "Khách mất cọc" };
const pageSize = 15;
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value));
const dateText = (iso: string, withTime = true) => new Intl.DateTimeFormat("vi-VN", withTime ? { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" } : { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));
const waitingOf = (row: Row) => row.items.reduce((sum, item) => sum + Math.max(0, item.base - item.reserved), 0);

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/customer-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string; added?: number };
  if (!response.ok) throw new Error(data.error || "Không xử lý được đơn đặt hàng.");
  return data;
}

export function CustomerOrdersClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("OPEN");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [modal, setModal] = useState<Modal>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter((row) => (!status || row.status === status) && (!term || [row.code, row.customerName, row.customerPhone || "", row.note || "", ...row.items.map((item) => `${item.name} ${item.sku || ""}`)].some((value) => value.toLowerCase().includes(term))));
  }, [query, rows, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const open = rows.filter((row) => row.status === "OPEN");
  const selectedRows = rows.filter((row) => selected.includes(row.id));
  const current = modal ? rows.find((row) => row.id === modal.id) || null : null;

  async function run(body: Record<string, unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      const data = await post(body);
      setNotice({ tone: "success", text: body.action === "topUp" ? (data.added ? `Đã giữ thêm ${data.added} sản phẩm.` : "Chưa có thêm hàng để giữ.") : success });
      setModal(null);
      setSelected([]);
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Bán hàng / Đặt hàng" title="Đặt hàng" description="Đơn đặt hàng giữ hàng cho khách, nhận cọc và chuyển thành hóa đơn khi khách lấy hàng. Tạo đơn đặt ở màn Thu ngân (nút Đặt hàng)." action={<a className="inline-flex min-h-10 items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800" href="/admin/pos">Tạo đơn đặt ở Thu ngân</a>} />
      {notice ? <p role={notice.tone === "error" ? "alert" : "status"} className={`rounded-lg px-4 py-3 text-sm font-semibold ${notice.tone === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{notice.text}</p> : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Đang giữ hàng" value={open.length} tone={open.length ? "blue" : "slate"} hint={`${money(open.reduce((sum, row) => sum + row.total, 0))} giá trị`} />
        <StatCard label="Tiền cọc đang giữ" value={money(open.reduce((sum, row) => sum + (row.depositStatus === "HELD" ? row.deposit : 0), 0))} tone="emerald" hint="Trừ vào hóa đơn khi khách lấy hàng" />
        <StatCard label="Đơn chờ hàng" value={open.filter((row) => waitingOf(row) > 0).length} tone={open.some((row) => waitingOf(row) > 0) ? "amber" : "slate"} hint="Thiếu tồn, chờ nhập hàng" />
        <StatCard label="Quá hẹn lấy hàng" value={open.filter((row) => row.overdue).length} tone={open.some((row) => row.overdue) ? "amber" : "slate"} hint="So với ngày hẹn" />
      </section>

      <FilterBar resultText={`${filtered.length} / ${rows.length} đơn đặt`}>
        <SearchField value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Mã đơn đặt, khách hàng, SĐT, hàng hóa" />
        <SelectField label="Trạng thái" value={status} onChange={(value) => { setStatus(value); setPage(1); setSelected([]); }}><option value="">Tất cả</option>{Object.entries(STATUS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</SelectField>
      </FilterBar>

      {selectedRows.length ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-white px-4 py-3 shadow-sm">
          <strong className="text-sm">{selectedRows.length} đơn đã chọn · {money(selectedRows.reduce((sum, row) => sum + row.total, 0))}</strong>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSelected([])}>Bỏ chọn</Button>
            <Button disabled={busy || selectedRows.length < 2 || new Set(selectedRows.map((row) => row.customerId)).size > 1} onClick={() => void run({ action: "merge", ids: selected }, "Đã gộp đơn đặt.")}>Gộp đơn</Button>
          </div>
        </section>
      ) : null}

      <DataPanel>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="w-10 px-4 py-3" /><th className="px-4 py-3 font-semibold">Mã đơn đặt</th><th className="px-4 py-3 font-semibold">Khách hàng</th><th className="px-4 py-3 font-semibold">Hàng đặt</th><th className="px-4 py-3 text-right font-semibold">Tổng</th><th className="px-4 py-3 text-right font-semibold">Cọc</th><th className="px-4 py-3 font-semibold">Trạng thái</th><th className="px-4 py-3 text-right font-semibold">Thao tác</th></tr></thead>
          <tbody>
            {visible.map((row) => {
              const waiting = waitingOf(row);
              return (
                <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/70">
                  <td className="px-4 py-3">{row.status === "OPEN" ? <input type="checkbox" aria-label={`Chọn ${row.code}`} checked={selected.includes(row.id)} onChange={(event) => setSelected((list) => (event.target.checked ? [...list, row.id] : list.filter((id) => id !== row.id)))} /> : null}</td>
                  <td className="px-4 py-3"><strong>{row.code}</strong><p className="mt-1 text-xs text-slate-500">{dateText(row.createdAt)}{row.expectedAt ? ` · hẹn ${dateText(row.expectedAt, false)}` : ""}</p>{row.overdue ? <p className="mt-1 text-xs font-semibold text-red-700">Quá hẹn lấy hàng</p> : null}</td>
                  <td className="px-4 py-3">{row.customerName}<p className="mt-1 text-xs text-slate-500">{row.customerPhone || ""}</p></td>
                  <td className="max-w-80 px-4 py-3 text-xs">{row.items.map((item) => `${item.name} ×${item.quantity}`).join(", ")}{row.status === "OPEN" && waiting ? <p className="mt-1 font-semibold text-amber-700">Chờ hàng {waiting} sản phẩm</p> : null}</td>
                  <td className="px-4 py-3 text-right font-semibold">{money(row.total)}</td>
                  <td className="px-4 py-3 text-right">{row.deposit ? money(row.deposit) : "-"}{row.deposit ? <p className="mt-1 text-xs text-slate-500">{DEPOSIT[row.depositStatus] || ""}</p> : null}</td>
                  <td className="px-4 py-3"><StatusBadge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusBadge>{row.invoiceCode ? <p className="mt-1 text-xs text-slate-500">HĐ {row.invoiceCode}</p> : row.mergedInto ? <p className="mt-1 text-xs text-slate-500">Gộp vào {row.mergedInto}</p> : null}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setModal({ mode: "detail", id: row.id })}>Xem</Button>{row.status === "OPEN" ? <a className="inline-flex min-h-9 items-center rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800" href={`/admin/pos?order=${row.id}`}>Lập hóa đơn</a> : null}</div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Chưa có đơn đặt phù hợp" description="Tạo đơn đặt ở màn Thu ngân: chọn khách, thêm hàng rồi bấm Đặt hàng." /> : null}
        <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>

      {modal?.mode === "detail" && current ? (
        <ModalShell title={`Đơn đặt ${current.code}`} onClose={() => setModal(null)} width="max-w-3xl" footer={current.status === "OPEN" ? <><Button variant="outline" onClick={() => setModal({ mode: "cancel", id: current.id })}>Hủy đơn</Button><Button variant="outline" disabled={busy || !waitingOf(current)} onClick={() => void run({ action: "topUp", id: current.id }, "")}>Giữ thêm hàng</Button><Button variant="outline" onClick={() => setModal({ mode: "deposit", id: current.id })}>Thu thêm cọc</Button><a className="inline-flex min-h-10 items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white" href={`/admin/pos?order=${current.id}`}>Lập hóa đơn</a></> : undefined}>
          <div className="grid gap-3 text-sm">
            <p>{current.customerName} {current.customerPhone || ""} · Tạo {dateText(current.createdAt)}{current.createdBy ? ` bởi ${current.createdBy}` : ""}{current.expectedAt ? ` · Hẹn lấy ${dateText(current.expectedAt, false)}` : ""}</p>
            {current.note ? <p className="text-slate-600">Ghi chú: {current.note}</p> : null}
            {current.cancelReason ? <p className="text-slate-600">Lý do hủy: {current.cancelReason}</p> : null}
            <table className="w-full">
              <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2">Hàng hóa</th><th className="py-2 text-right">SL</th><th className="py-2 text-right">Đơn giá</th><th className="py-2 text-right">Thành tiền</th><th className="py-2 text-right">Đang giữ</th></tr></thead>
              <tbody>{current.items.map((item, index) => <tr key={index} className="border-b border-slate-100"><td className="py-2">{item.name}<span className="block text-xs text-slate-500">{item.sku} · {item.unitName}</span></td><td className="py-2 text-right">{item.quantity}</td><td className="py-2 text-right">{money(item.price)}</td><td className="py-2 text-right">{money(item.total)}</td><td className={`py-2 text-right ${current.status === "OPEN" && item.reserved < item.base ? "font-semibold text-amber-700" : ""}`}>{current.status === "OPEN" ? `${item.reserved}/${item.base}` : "-"}</td></tr>)}</tbody>
            </table>
            <div className="grid gap-1 justify-self-end text-right">
              {current.discount ? <span>Giảm giá: -{money(current.discount)}</span> : null}
              <strong className="text-base">Tổng: {money(current.total)}</strong>
              {current.deposit ? <span>Cọc: {money(current.deposit)} ({current.depositFund === "BANK" ? "chuyển khoản" : "tiền mặt"}) · {DEPOSIT[current.depositStatus] || ""}</span> : null}
            </div>
          </div>
        </ModalShell>
      ) : null}
      {modal?.mode === "deposit" && current ? <DepositModal row={current} busy={busy} onClose={() => setModal(null)} onSubmit={(amount, fund) => void run({ action: "deposit", id: current.id, amount, fund }, `Đã thu cọc ${money(amount)}.`)} /> : null}
      {modal?.mode === "cancel" && current ? <CancelModal row={current} busy={busy} onClose={() => setModal(null)} onSubmit={(reason, deposit) => void run({ action: "cancel", id: current.id, reason, deposit }, `Đã hủy đơn đặt ${current.code}.`)} /> : null}
    </AdminPage>
  );
}

function DepositModal({ row, busy, onClose, onSubmit }: { row: Row; busy: boolean; onClose: () => void; onSubmit: (amount: number, fund: "CASH" | "BANK") => void }) {
  const remaining = Math.max(0, row.total - (row.depositStatus === "HELD" ? row.deposit : 0));
  const [amount, setAmount] = useState(remaining);
  const [fund, setFund] = useState<"CASH" | "BANK">(row.depositFund || "CASH");
  return (
    <ModalShell title={`Thu cọc ${row.code}`} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button disabled={busy || !(amount > 0)} onClick={() => onSubmit(amount, fund)}>Thu cọc</Button></>}>
      <div className="grid gap-3">
        <p className="text-sm text-slate-600">Đã cọc {money(row.deposit)} · Còn có thể cọc tối đa {money(remaining)}</p>
        <Field label="Số tiền"><input className={inputClass} type="number" min={0} max={remaining} value={amount || ""} onChange={(event) => setAmount(Math.min(remaining, Number(event.target.value) || 0))} /></Field>
        <Field label="Hình thức"><select className={inputClass} value={fund} disabled={Boolean(row.depositFund)} onChange={(event) => setFund(event.target.value as "CASH" | "BANK")}><option value="CASH">Tiền mặt</option><option value="BANK">Chuyển khoản</option></select></Field>
      </div>
    </ModalShell>
  );
}

function CancelModal({ row, busy, onClose, onSubmit }: { row: Row; busy: boolean; onClose: () => void; onSubmit: (reason: string, deposit: "REFUND" | "FORFEIT" | null) => void }) {
  const held = row.depositStatus === "HELD" ? row.deposit : 0;
  const [reason, setReason] = useState("");
  const [deposit, setDeposit] = useState<"REFUND" | "FORFEIT">("REFUND");
  return (
    <ModalShell title={`Hủy đơn đặt ${row.code}`} onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Không hủy</Button><Button disabled={busy} onClick={() => onSubmit(reason, held ? deposit : null)}>Xác nhận hủy</Button></>}>
      <div className="grid gap-3 text-sm">
        <p>Hàng đang giữ sẽ được trả về kho để bán.</p>
        <Field label="Lý do hủy"><input className={inputClass} value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} placeholder="Khách không lấy nữa" /></Field>
        {held ? (
          <fieldset className="grid gap-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold text-slate-600">Tiền cọc {money(held)}</legend>
            <label className="flex items-center gap-2"><input type="radio" checked={deposit === "REFUND"} onChange={() => setDeposit("REFUND")} />Hoàn cọc cho khách (lập phiếu chi)</label>
            <label className="flex items-center gap-2"><input type="radio" checked={deposit === "FORFEIT"} onChange={() => setDeposit("FORFEIT")} />Khách mất cọc (tính vào thu nhập khác)</label>
          </fieldset>
        ) : null}
      </div>
    </ModalShell>
  );
}
