"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AdminPage, Button, DataPanel, EmptyState, FilterBar, PageHeader, Pagination, SearchField, SelectField } from "@/components/admin/ui";

type Log = { id: string; channelId: string; action: string; status: string; message: string; createdAt: string };
type Order = { id: string; channelId: string; channelOrderCode: string; orderId: string | null; status: string; error: string | null };
type Channel = { id: string; name: string };

export function ChannelLogsClient({ logs, orders, channels, canWrite }: { logs: Log[]; orders: Order[]; channels: Channel[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState("");
  const [action, setAction] = useState("");
  const [status, setStatus] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [page, setPage] = useState(1);
  const [orderPage, setOrderPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const filtered = logs.filter(row => (!channel || row.channelId === channel) && (!action || row.action === action) && (!status || row.status === status) && row.message.toLowerCase().includes(query.toLowerCase()));
  const filteredOrders = orders.filter(row => (!channel || row.channelId === channel) && (!orderStatus || row.status === orderStatus));
  const pageCount = Math.max(1, Math.ceil(filtered.length / 12));
  const current = Math.min(page, pageCount);
  const orderPageCount = Math.max(1, Math.ceil(filteredOrders.length / 12));
  const currentOrderPage = Math.min(orderPage, orderPageCount);
  const channelName = (id: string) => channels.find(row => row.id === id)?.name || id;

  async function run(body: { action: string; id: string; status?: string }) {
    if (busy) return;
    setBusy(body.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/sales-channels/logs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage("Đã xử lý đơn sàn.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể xử lý.");
      router.refresh();
    } finally {
      setBusy("");
    }
  }

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Thiết lập / Kênh bán hàng" title="Nhật ký đồng bộ" description="Theo dõi đồng bộ và xử lý đơn sàn lỗi." />
      {message && <p role="status" className="text-emerald-700">{message}</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <FilterBar resultText={`${filtered.length} nhật ký`}>
        <SearchField value={query} onChange={value => { setQuery(value); setPage(1); }} placeholder="Tìm kiếm" />
        <SelectField label="Kênh" value={channel} onChange={value => { setChannel(value); setPage(1); setOrderPage(1); }}><option value="">Tất cả</option>{channels.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</SelectField>
        <SelectField label="Hành động" value={action} onChange={value => { setAction(value); setPage(1); }}><option value="">Tất cả</option>{["STOCK_PUSH", "ORDER_PULL", "STATUS_UPDATE", "TEST"].map(value => <option key={value}>{value}</option>)}</SelectField>
        <SelectField label="Trạng thái" value={status} onChange={value => { setStatus(value); setPage(1); }}><option value="">Tất cả</option>{["SUCCESS", "FAILED", "PARTIAL"].map(value => <option key={value}>{value}</option>)}</SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="bg-slate-100"><tr>{["Thời gian", "Kênh", "Hành động", "Trạng thái", "Nội dung"].map(value => <th key={value} className="p-3">{value}</th>)}</tr></thead>
          <tbody>{filtered.slice((current - 1) * 12, current * 12).map(row => <tr key={row.id} className="border-t"><td className="p-3">{new Date(row.createdAt).toLocaleString("vi-VN")}</td><td className="p-3">{channelName(row.channelId)}</td><td className="p-3">{row.action}</td><td className="p-3">{row.status}</td><td className="p-3">{row.message}</td></tr>)}</tbody>
        </table>
        {!filtered.length && <EmptyState title="Chưa có nhật ký" description="Thử đồng bộ hoặc thay đổi bộ lọc." />}
        <Pagination page={current} pageCount={pageCount} onPageChange={setPage} />
      </DataPanel>
      <h2 className="text-lg font-semibold">Đơn sàn</h2>
      <FilterBar resultText={`${filteredOrders.length} đơn`}>
        <SelectField label="Trạng thái đơn sàn" value={orderStatus} onChange={value => { setOrderStatus(value); setOrderPage(1); }}><option value="">Tất cả</option>{["NEW", "CONFIRMED", "SHIPPING", "COMPLETED", "CANCELLED", "RETURNED", "FAILED"].map(value => <option key={value}>{value}</option>)}</SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead className="bg-slate-100"><tr>{["Kênh", "Mã đơn sàn", "Trạng thái", "Lỗi", "Thao tác"].map(value => <th key={value} className="p-3">{value}</th>)}</tr></thead>
          <tbody>{filteredOrders.slice((currentOrderPage - 1) * 12, currentOrderPage * 12).map(row => (
            <tr key={row.id} className="border-t">
              <td className="p-3">{channelName(row.channelId)}</td><td className="p-3">{row.channelOrderCode}</td><td className="p-3">{row.status}</td><td className="p-3">{row.error || "-"}</td>
              <td className="p-3">{canWrite && <div className="flex gap-2">
                {row.status === "FAILED" && <Button variant="outline" disabled={!!busy} onClick={() => void run({ action: "retry", id: row.id })}>{busy === row.id ? "Đang xử lý..." : "Thử lại"}</Button>}
                {row.orderId && !["COMPLETED", "CANCELLED", "RETURNED"].includes(row.status) && <>
                  <Button variant="outline" disabled={!!busy} onClick={() => void run({ action: "status", id: row.id, status: "COMPLETED" })}>Hoàn tất</Button>
                  <Button variant="outline" disabled={!!busy} onClick={() => { if (confirm("Hủy đơn sàn và nhả hàng giữ?")) void run({ action: "status", id: row.id, status: "CANCELLED" }); }}>Hủy đơn</Button>
                </>}
              </div>}</td>
            </tr>
          ))}</tbody>
        </table>
        {!filteredOrders.length && <EmptyState title="Chưa có đơn sàn" description="Kéo đơn hoặc thay đổi bộ lọc." />}
        <Pagination page={currentOrderPage} pageCount={orderPageCount} onPageChange={setOrderPage} />
      </DataPanel>
    </AdminPage>
  );
}
