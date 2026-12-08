"use client";

import { printHref } from "@/lib/print-templates";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Search } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, inputClass, ModalShell, PageHeader, Pagination, StatCard, StatusBadge, textareaClass } from "@/components/admin/ui";
import type { CashEntry, CashTotals } from "@/server/services/cash-book-service";

type Filters = { range: string; from: string; to: string; fund: string; type: string; search: string };
type ModalState = { mode: "create"; type: "RECEIPT" | "PAYMENT" } | { mode: "detail"; entry: CashEntry } | null;

const pageSize = 20;
const fundLabels: Record<string, string> = { CASH: "Tiền mặt", BANK: "Ngân hàng" };
const sourceLabels: Record<string, string> = {
  ORDER_PAYMENT: "Tự động từ đơn hàng",
  REFUND: "Tự động từ trả hàng",
  EXPENSE: "Tự động từ Chi phí",
  SUPPLIER_RETURN: "Tự động từ trả hàng nhập",
  VOUCHER: "Lập tại Sổ quỹ",
};

export function CashBookClient({
  filters,
  ranges,
  entries,
  totals,
  netShown,
  canWrite,
  today,
  receiptCategories,
  paymentCategories,
}: {
  filters: Filters;
  ranges: Array<{ value: string; label: string }>;
  entries: CashEntry[];
  totals: CashTotals;
  netShown: number;
  canWrite: boolean;
  today: string;
  receiptCategories: string[];
  paymentCategories: string[];
}) {
  const [range, setRange] = useState(filters.range);
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<ModalState>(null);
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = entries.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const fundText = filters.fund ? fundLabels[filters.fund] : "Tổng quỹ";

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Tài chính / Sổ quỹ"
        title="Sổ quỹ"
        description="Theo dõi mọi khoản tiền vào ra theo quỹ tiền mặt và ngân hàng. Thu tiền đơn, hoàn tiền, chi phí và thanh toán công nợ được ghi tự động."
        action={
          canWrite ? (
            <>
              <Button onClick={() => setModal({ mode: "create", type: "RECEIPT" })}><Plus className="mr-2 size-4" />Lập phiếu thu</Button>
              <Button tone="red" onClick={() => setModal({ mode: "create", type: "PAYMENT" })}><Minus className="mr-2 size-4" />Lập phiếu chi</Button>
            </>
          ) : null
        }
      />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Quỹ đầu kỳ" value={money(totals.opening)} hint={fundText} />
        <StatCard label="Tổng thu" value={money(totals.receipts)} tone="emerald" hint="Trong khoảng thời gian" />
        <StatCard label="Tổng chi" value={money(-totals.payments)} tone="red" hint="Trong khoảng thời gian" />
        <StatCard label="Tồn quỹ" value={money(totals.closing)} tone="blue" hint={fundText} />
      </section>

      <form method="get" className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-64 flex-1 gap-1 text-xs font-semibold text-slate-700">
            <span>Tìm kiếm</span>
            <span className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input name="search" defaultValue={filters.search} className="h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm font-normal outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" placeholder="Mã phiếu, loại thu chi, người nộp/nhận" />
            </span>
          </label>
          <FilterSelect label="Thời gian" name="range" value={range} onChange={setRange}>
            {ranges.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </FilterSelect>
          {range === "custom" ? (
            <>
              <label className="grid gap-1 text-xs font-semibold text-slate-700"><span>Từ ngày</span><input type="date" name="from" defaultValue={filters.from} max={today} className="h-9 rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="grid gap-1 text-xs font-semibold text-slate-700"><span>Đến ngày</span><input type="date" name="to" defaultValue={filters.to} max={today} className="h-9 rounded-md border border-slate-200 px-2 text-sm" /></label>
            </>
          ) : null}
          <FilterSelect label="Quỹ" name="fund" value={filters.fund}>
            <option value="">Tổng quỹ</option>
            <option value="CASH">Tiền mặt</option>
            <option value="BANK">Ngân hàng</option>
          </FilterSelect>
          <FilterSelect label="Loại chứng từ" name="type" value={filters.type}>
            <option value="">Thu và chi</option>
            <option value="RECEIPT">Phiếu thu</option>
            <option value="PAYMENT">Phiếu chi</option>
          </FilterSelect>
          <Button type="submit" variant="outline">Lọc</Button>
          <div className="flex h-9 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">{entries.length} phiếu · {signedMoney(netShown)}</div>
        </div>
      </form>

      <DataPanel>
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Mã phiếu</th>
              <th className="px-4 py-3 font-semibold">Thời gian</th>
              <th className="px-4 py-3 font-semibold">Loại thu chi</th>
              <th className="px-4 py-3 font-semibold">Người nộp/nhận</th>
              <th className="px-4 py-3 font-semibold">Quỹ</th>
              <th className="px-4 py-3 text-right font-semibold">Giá trị</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((entry) => (
              <tr key={`${entry.source}-${entry.id}`} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50/70 ${entry.cancelled ? "text-slate-400 line-through" : ""}`} onClick={() => setModal({ mode: "detail", entry })}>
                <td className="px-4 py-3 font-semibold">{entry.code}</td>
                <td className="px-4 py-3">{dateTime(entry.occurredAt)}</td>
                <td className="px-4 py-3">{entry.category}</td>
                <td className="px-4 py-3">{entry.partner}</td>
                <td className="px-4 py-3">{fundLabels[entry.fund]}</td>
                <td className={`px-4 py-3 text-right font-semibold ${entry.cancelled ? "" : entry.type === "RECEIPT" ? "text-emerald-700" : "text-red-600"}`}>{entry.type === "RECEIPT" ? money(entry.amount) : money(-entry.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Chưa có phiếu thu chi" description="Đổi khoảng thời gian, bộ lọc quỹ hoặc lập phiếu thu/chi mới." /> : null}
        <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>

      {modal?.mode === "create" ? <VoucherModal type={modal.type} today={today} categories={modal.type === "RECEIPT" ? receiptCategories : paymentCategories} onClose={() => setModal(null)} /> : null}
      {modal?.mode === "detail" ? <EntryDetail entry={modal.entry} canWrite={canWrite} onClose={() => setModal(null)} /> : null}
    </AdminPage>
  );
}

function FilterSelect({ label, name, value, onChange, children }: { label: string; name: string; value: string; onChange?: (value: string) => void; children: React.ReactNode }) {
  return (
    <label className="grid min-w-40 gap-1 text-xs font-semibold text-slate-700">
      <span>{label}</span>
      <select name={name} defaultValue={onChange ? undefined : value} value={onChange ? value : undefined} onChange={onChange ? (event) => onChange(event.target.value) : undefined} className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm font-normal">
        {children}
      </select>
    </label>
  );
}

async function postCash(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/cash-book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Không thể lưu phiếu.");
}

function VoucherModal({ type, today, categories, onClose }: { type: "RECEIPT" | "PAYMENT"; today: string; categories: string[]; onClose: () => void }) {
  const router = useRouter();
  const [fund, setFund] = useState("CASH");
  const [category, setCategory] = useState(categories[0]);
  const [amount, setAmount] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label = type === "RECEIPT" ? "phiếu thu" : "phiếu chi";

  async function submit() {
    const value = Number(amount);
    if (!(value > 0)) return setError("Nhập số tiền lớn hơn 0.");
    setBusy(true);
    setError("");
    try {
      await postCash({ action: "create", type, fund, category, amount: value, partnerName: partnerName || null, note: note || null, occurredOn });
      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể lưu phiếu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title={`Lập ${label}`}
      onClose={onClose}
      width="max-w-xl"
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button disabled={busy} onClick={submit}>Lưu {label}</Button></>}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Quỹ">
          <select className={inputClass} value={fund} onChange={(event) => setFund(event.target.value)}>
            <option value="CASH">Tiền mặt</option>
            <option value="BANK">Ngân hàng</option>
          </select>
        </Field>
        <Field label={type === "RECEIPT" ? "Loại thu" : "Loại chi"}>
          <select className={inputClass} value={category} onChange={(event) => setCategory(event.target.value)}>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Số tiền">
          <input className={`${inputClass} text-right`} type="number" min={1} value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
        </Field>
        <Field label="Ngày">
          <input className={inputClass} type="date" max={today} value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
        </Field>
        <Field label={type === "RECEIPT" ? "Người nộp" : "Người nhận"} wide>
          <input className={inputClass} value={partnerName} onChange={(event) => setPartnerName(event.target.value)} maxLength={120} />
        </Field>
        <Field label="Ghi chú" wide><textarea className={textareaClass} rows={3} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} /></Field>
        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 md:col-span-2" role="alert">{error}</p> : null}
        {type === "PAYMENT" ? <p className="text-xs text-slate-500 md:col-span-2">Chi phí ghi ở màn hình Chi phí đã tự vào Sổ quỹ, không cần lập thêm phiếu chi.</p> : null}
      </div>
    </ModalShell>
  );
}

function EntryDetail({ entry, canWrite, onClose }: { entry: CashEntry; canWrite: boolean; onClose: () => void }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function cancel() {
    if (!confirm(`Hủy phiếu ${entry.code}? Phiếu đã hủy không còn tính vào tồn quỹ.`)) return;
    setBusy(true);
    setError("");
    try {
      await postCash({ action: "cancel", id: entry.id });
      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể hủy phiếu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title={`${entry.type === "RECEIPT" ? "Phiếu thu" : "Phiếu chi"} ${entry.code}`}
      onClose={onClose}
      width="max-w-2xl"
      footer={
        <>
          {entry.source === "VOUCHER" ? <a className="inline-flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50" href={printHref("CASH_VOUCHER", entry.id)} target="_blank" rel="noopener">In phiếu</a> : null}
          {entry.link ? <a className="inline-flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50" href={entry.link}>Mở chứng từ gốc</a> : null}
          {canWrite && entry.cancellable ? <Button tone="red" disabled={busy} onClick={cancel}>Hủy phiếu</Button> : null}
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Info label="Trạng thái" value={entry.cancelled ? <StatusBadge tone="red">Đã hủy</StatusBadge> : <StatusBadge tone="emerald">Đã thanh toán</StatusBadge>} />
        <Info label="Thời gian" value={dateTime(entry.occurredAt)} />
        <Info label={entry.type === "RECEIPT" ? "Loại thu" : "Loại chi"} value={entry.category} />
        <Info label="Quỹ" value={fundLabels[entry.fund]} />
        <Info label={entry.type === "RECEIPT" ? "Người nộp" : "Người nhận"} value={entry.partner} />
        <Info label="Giá trị" value={money(entry.amount)} />
        <Info label="Người tạo" value={entry.createdBy} />
        <Info label="Nguồn" value={sourceLabels[entry.source]} />
        <div className="md:col-span-2"><Info label="Ghi chú" value={entry.note || "-"} /></div>
        {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 md:col-span-2" role="alert">{error}</p> : null}
        {!entry.cancellable && !entry.cancelled ? <p className="text-xs text-slate-500 md:col-span-2">Phiếu tự động chỉ thay đổi được từ chứng từ gốc.</p> : null}
      </div>
    </ModalShell>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs font-semibold text-slate-500">{label}</span><div className="mt-1 text-sm font-semibold text-slate-900">{value}</div></div>;
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
}

function signedMoney(value: number) {
  return value > 0 ? `+${money(value)}` : money(value);
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}
