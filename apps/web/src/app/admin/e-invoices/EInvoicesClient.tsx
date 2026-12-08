"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, FilePlus2, RotateCcw, XCircle } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Invoice = {
  id: string;
  orderId: string;
  orderCode: string;
  status: string;
  provider: string;
  sandbox: boolean;
  buyerName: string | null;
  buyerTaxCode: string | null;
  buyerAddress: string | null;
  buyerEmail: string | null;
  buyerPhone: string | null;
  templateCode: string | null;
  series: string | null;
  invoiceNo: string | null;
  lookupCode: string | null;
  vatRate: number | null;
  amount: number;
  vatAmount: number;
  totalAmount: number;
  error: string | null;
  issuedAt: string | null;
  createdAt: string;
  cancelReason: string | null;
};
type OrderOption = { id: string; orderCode: string; total: number; createdAt: string; customerName: string | null; customerPhone: string | null; customerEmail: string | null; customerAddress: string | null };
type Buyer = { name: string; taxCode: string; address: string; email: string; phone: string };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const timeText = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }) : "—");

function statusBadge(status: string) {
  if (status === "ISSUED") return <StatusBadge tone="emerald">Đã phát hành</StatusBadge>;
  if (status === "FAILED") return <StatusBadge tone="red">Lỗi phát hành</StatusBadge>;
  if (status === "CANCELLED") return <StatusBadge tone="slate">Đã hủy</StatusBadge>;
  return <StatusBadge tone="amber">Đang phát hành</StatusBadge>;
}

async function postInvoice(body: unknown) {
  const response = await fetch("/api/admin/e-invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { error?: string; status?: string };
  return response.ok ? { error: null, data } : { error: data.error || "Không thể xử lý hóa đơn.", data };
}

const toPayload = (buyer: Buyer) => ({ name: buyer.name.trim() || null, taxCode: buyer.taxCode.trim() || null, address: buyer.address.trim() || null, email: buyer.email.trim() || null, phone: buyer.phone.trim() || null });

export function EInvoicesClient({ rows, orders, setup, canWrite, initialOrderCode }: { rows: Invoice[]; orders: OrderOption[]; setup: { enabled: boolean; providerName: string | null; sandbox: boolean }; canWrite: boolean; initialOrderCode: string | null }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const initialOrder = initialOrderCode ? orders.find((order) => order.orderCode === initialOrderCode) || null : null;
  const [issuing, setIssuing] = useState<OrderOption | "pick" | null>(canWrite && setup.enabled && initialOrder ? initialOrder : null);
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!term || [row.orderCode, row.invoiceNo, row.buyerName, row.buyerTaxCode, row.lookupCode].some((value) => (value || "").toLowerCase().includes(term))) && (!status || row.status === status));

  async function retry(row: Invoice) {
    setError("");
    const result = await postInvoice({ action: "retry", id: row.id });
    if (result.error) setError(result.error);
    router.refresh();
  }

  async function cancel(row: Invoice) {
    const reason = window.prompt(row.status === "FAILED" ? `Bỏ hóa đơn lỗi của đơn ${row.orderCode}? Nhập lý do:` : `Hủy hóa đơn số ${row.invoiceNo}? Việc hủy sẽ gửi tới nhà cung cấp. Nhập lý do:`, "");
    if (reason === null) return;
    setError("");
    const result = await postInvoice({ action: "cancel", id: row.id, reason });
    if (result.error) setError(result.error);
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Tài chính / Hóa đơn điện tử"
        title="Hóa đơn điện tử"
        description="Xuất hóa đơn điện tử từ đơn bán đã hoàn thành, theo dõi số hóa đơn, mã tra cứu, phát hành lại khi lỗi và hủy khi cần."
        action={canWrite && setup.enabled ? <Button onClick={() => setIssuing("pick")}><FilePlus2 className="mr-2 size-4" />Xuất hóa đơn</Button> : null}
      />
      {!setup.enabled ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Chưa bật hóa đơn điện tử. <Link href="/admin/settings/e-invoice" className="font-semibold underline">Mở thiết lập</Link> để chọn nhà cung cấp, nhập mã số thuế, ký hiệu.</p>
      ) : (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">Nhà cung cấp: <strong>{setup.providerName}</strong>{setup.sandbox ? " · môi trường thử nghiệm" : " · môi trường chính thức"}</p>
      )}
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} hóa đơn`}>
        <SearchField value={query} onChange={setQuery} placeholder="Mã đơn, số hóa đơn, người mua, MST" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="ISSUED">Đã phát hành</option><option value="FAILED">Lỗi phát hành</option><option value="PENDING">Đang phát hành</option><option value="CANCELLED">Đã hủy</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Ký hiệu, số</th>
              <th className="px-4 py-3 font-semibold">Đơn hàng</th>
              <th className="px-4 py-3 font-semibold">Người mua</th>
              <th className="px-4 py-3 text-right font-semibold">Tổng tiền</th>
              <th className="px-4 py-3 font-semibold">Thời gian</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                <td className="px-4 py-3"><strong className="font-mono">{row.invoiceNo ? `${row.series}-${row.invoiceNo}` : row.series || "—"}</strong><p className="text-xs text-slate-500">{row.provider}{row.sandbox ? " (thử nghiệm)" : ""}</p></td>
                <td className="px-4 py-3 font-mono">{row.orderCode}</td>
                <td className="px-4 py-3">{row.buyerName || "Khách lẻ"}{row.buyerTaxCode ? <p className="text-xs text-slate-500">MST {row.buyerTaxCode}</p> : null}</td>
                <td className="px-4 py-3 text-right font-semibold">{money(row.totalAmount)}</td>
                <td className="px-4 py-3">{timeText(row.issuedAt || row.createdAt)}</td>
                <td className="px-4 py-3">{statusBadge(row.status)}{row.error ? <p className="mt-1 max-w-xs text-xs text-red-600">{row.error}</p> : null}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setViewing(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><Eye className="size-4" />Xem</button>
                    {canWrite && row.status === "FAILED" ? <button type="button" onClick={() => void retry(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><RotateCcw className="size-4" />Thử lại</button> : null}
                    {canWrite && (row.status === "ISSUED" || row.status === "FAILED") ? <button type="button" onClick={() => void cancel(row)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 font-semibold text-red-700 hover:bg-red-50"><XCircle className="size-4" />{row.status === "FAILED" ? "Bỏ" : "Hủy"}</button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có hóa đơn điện tử" description="Bấm Xuất hóa đơn, chọn đơn bán đã hoàn thành và nhập thông tin người mua." /> : null}
      </DataPanel>
      {issuing ? <IssueModal orders={orders} order={issuing === "pick" ? null : issuing} onClose={() => setIssuing(null)} onDone={() => { setIssuing(null); router.refresh(); }} /> : null}
      {viewing ? <InvoiceDetail row={viewing} onClose={() => setViewing(null)} /> : null}
    </AdminPage>
  );
}

function IssueModal({ orders, order: initial, onClose, onDone }: { orders: OrderOption[]; order: OrderOption | null; onClose: () => void; onDone: () => void }) {
  const [order, setOrder] = useState<OrderOption | null>(initial);
  const [search, setSearch] = useState("");
  const [buyer, setBuyer] = useState<Buyer>(() => ({ name: initial?.customerName || "", taxCode: "", address: initial?.customerAddress || "", email: initial?.customerEmail || "", phone: initial?.customerPhone || "" }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const term = search.trim().toLowerCase();
  const matches = term ? orders.filter((item) => item.orderCode.toLowerCase().includes(term) || (item.customerName || "").toLowerCase().includes(term) || (item.customerPhone || "").includes(term)).slice(0, 8) : [];

  function choose(item: OrderOption) {
    setOrder(item);
    setSearch("");
    setBuyer({ name: item.customerName || "", taxCode: "", address: item.customerAddress || "", email: item.customerEmail || "", phone: item.customerPhone || "" });
  }

  async function issue() {
    if (!order || saving) return;
    if (buyer.taxCode.trim() && (!buyer.name.trim() || !buyer.address.trim())) return setError("Hóa đơn cho doanh nghiệp cần tên đơn vị và địa chỉ.");
    setSaving(true);
    setError("");
    const result = await postInvoice({ action: "issue", orderId: order.id, buyer: toPayload(buyer) }).catch(() => ({ error: "Mất kết nối, vui lòng thử lại.", data: {} }));
    setSaving(false);
    if (result.error) setError(result.error);
    else onDone();
  }

  return (
    <ModalShell title="Xuất hóa đơn điện tử" onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void issue()} disabled={!order || saving}>{saving ? "Đang phát hành..." : "Phát hành"}</Button></>}>
      <div className="grid gap-3 text-sm">
        {order ? (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span><strong className="font-mono">{order.orderCode}</strong> · {new Date(order.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</span>
            <span className="font-semibold">{money(order.total)}</span>
            {!initial ? <button type="button" onClick={() => setOrder(null)} className="text-blue-700 hover:underline">Đổi đơn</button> : null}
          </div>
        ) : (
          <label className="relative block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Chọn đơn bán đã hoàn thành (90 ngày gần đây)</span>
            <input className={`${inputClass} w-full`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm mã đơn, tên hoặc số điện thoại khách" aria-label="Tìm đơn hàng" autoFocus />
            {matches.length ? (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
                {matches.map((item) => (
                  <li key={item.id}><button type="button" onClick={() => choose(item)} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"><span><span className="font-mono">{item.orderCode}</span> <span className="text-slate-500">{item.customerName || "Khách lẻ"}</span></span><span>{money(item.total)}</span></button></li>
                ))}
              </ul>
            ) : null}
          </label>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Tên người mua / đơn vị"><input className={inputClass} value={buyer.name} maxLength={200} onChange={(event) => setBuyer({ ...buyer, name: event.target.value })} placeholder="Để trống nếu khách không lấy thông tin" /></Field>
          <Field label="Mã số thuế"><input className={inputClass} value={buyer.taxCode} maxLength={14} inputMode="numeric" onChange={(event) => setBuyer({ ...buyer, taxCode: event.target.value.replace(/[^\d-]/g, "") })} /></Field>
          <Field label="Địa chỉ" wide><input className={inputClass} value={buyer.address} maxLength={300} onChange={(event) => setBuyer({ ...buyer, address: event.target.value })} /></Field>
          <Field label="Email nhận hóa đơn"><input className={inputClass} type="email" value={buyer.email} maxLength={120} onChange={(event) => setBuyer({ ...buyer, email: event.target.value })} /></Field>
          <Field label="Điện thoại"><input className={inputClass} value={buyer.phone} maxLength={20} onChange={(event) => setBuyer({ ...buyer, phone: event.target.value })} /></Field>
        </div>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}

function InvoiceDetail({ row, onClose }: { row: Invoice; onClose: () => void }) {
  const items: Array<[string, string]> = [
    ["Đơn hàng", row.orderCode],
    ["Nhà cung cấp", `${row.provider}${row.sandbox ? " (thử nghiệm)" : ""}`],
    ["Mẫu số, ký hiệu", `${row.templateCode || "—"} · ${row.series || "—"}`],
    ["Số hóa đơn", row.invoiceNo || "—"],
    ["Mã tra cứu", row.lookupCode || "—"],
    ["Ngày phát hành", timeText(row.issuedAt)],
    ["Người mua", row.buyerName || "Khách lẻ"],
    ["Mã số thuế", row.buyerTaxCode || "—"],
    ["Địa chỉ", row.buyerAddress || "—"],
    ["Email, điện thoại", [row.buyerEmail, row.buyerPhone].filter(Boolean).join(" · ") || "—"],
    ["Tiền trước thuế", money(row.amount)],
    [`Thuế GTGT${row.vatRate !== null ? ` ${row.vatRate}%` : ""}`, row.vatRate === null ? "Không tách thuế" : money(row.vatAmount)],
    ["Tổng thanh toán", money(row.totalAmount)],
  ];
  return (
    <ModalShell title={`Hóa đơn ${row.invoiceNo ? `${row.series}-${row.invoiceNo}` : row.orderCode}`} onClose={onClose} width="max-w-xl">
      <div className="grid gap-3 text-sm">
        <div>{statusBadge(row.status)}</div>
        <dl className="grid grid-cols-[10rem_1fr] gap-y-2">
          {items.map(([label, value]) => <Fragment key={label}><dt className="text-slate-500">{label}</dt><dd className="font-medium">{value}</dd></Fragment>)}
        </dl>
        {row.error ? <p className="rounded-md bg-red-50 px-3 py-2 text-red-700">{row.error}</p> : null}
        {row.cancelReason ? <p className="rounded-md bg-slate-100 px-3 py-2">Lý do hủy: {row.cancelReason}</p> : null}
      </div>
    </ModalShell>
  );
}
