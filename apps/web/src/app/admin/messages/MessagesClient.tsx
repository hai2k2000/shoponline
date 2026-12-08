"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cake, RotateCcw, Send, SendHorizonal } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";

type Message = {
  id: string;
  channel: string;
  provider: string;
  event: string;
  customerName: string | null;
  orderCode: string | null;
  phone: string;
  content: string | null;
  templateId: string | null;
  status: string;
  attempts: number;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
};
type Setup = { enabled: boolean; providerName: string | null; channel: string | null; birthdayEnabled: boolean; queued: number };

const timeText = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const maskPhone = (phone: string) => `${phone.slice(0, 4)}***${phone.slice(-3)}`;

function statusBadge(status: string) {
  if (status === "SENT") return <StatusBadge tone="emerald">Đã gửi</StatusBadge>;
  if (status === "FAILED") return <StatusBadge tone="red">Lỗi</StatusBadge>;
  if (status === "SKIPPED") return <StatusBadge tone="slate">Bỏ qua</StatusBadge>;
  if (status === "SENDING") return <StatusBadge tone="blue">Đang gửi</StatusBadge>;
  return <StatusBadge tone="amber">Đang chờ</StatusBadge>;
}

async function postMessage(body: unknown) {
  const response = await fetch("/api/admin/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  return response.ok ? { error: null, data } : { error: data.error || "Không thể gửi tin nhắn.", data };
}

export function MessagesClient({ rows, setup, canWrite }: { rows: Message[]; setup: Setup; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const term = query.trim().toLowerCase();
  const filtered = rows.filter((row) => (!term || [row.phone, row.customerName, row.orderCode, row.content, row.event].some((value) => (value || "").toLowerCase().includes(term))) && (!status || row.status === status));

  async function run(body: unknown, describe: (data: Record<string, unknown>) => string) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const result = await postMessage(body).catch(() => ({ error: "Mất kết nối, vui lòng thử lại.", data: {} }));
    setBusy(false);
    setNotice(result.error ? { tone: "error", text: result.error } : { tone: "ok", text: describe(result.data) });
    router.refresh();
  }

  const birthdays = () => run({ action: "birthdays" }, (data) => `Hôm nay có ${data.birthdays} khách sinh nhật. Đã xếp ${data.queued} tin, gửi được ${data.sent}, lỗi ${data.failed}.`);
  const dispatch = () => run({ action: "dispatch" }, (data) => `Gửi được ${data.sent} tin, lỗi ${data.failed}.`);
  const retry = (row: Message) => run({ action: "retry", id: row.id }, (data) => (data.status === "SENT" ? "Đã gửi lại thành công." : `Gửi lại chưa được: ${String(data.error || "lỗi không rõ")}`));

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Khách hàng / Tin nhắn Zalo, SMS"
        title="Tin nhắn Zalo, SMS"
        description="Nhật ký tin Zalo ZNS, SMS gửi cho khách: cảm ơn sau mua hàng, chúc mừng sinh nhật, tin gửi tay. Gửi lại tin bị lỗi."
        action={canWrite && setup.enabled ? (
          <div className="flex flex-wrap gap-2">
            {setup.queued ? <Button variant="outline" onClick={() => void dispatch()} disabled={busy}><SendHorizonal className="mr-2 size-4" />Gửi {setup.queued} tin đang chờ</Button> : null}
            {setup.birthdayEnabled ? <Button variant="outline" onClick={() => void birthdays()} disabled={busy}><Cake className="mr-2 size-4" />Gửi chúc mừng sinh nhật hôm nay</Button> : null}
            {setup.channel !== "ZNS" ? <Button onClick={() => setComposing(true)}><Send className="mr-2 size-4" />Gửi tin</Button> : null}
          </div>
        ) : null}
      />
      {!setup.enabled ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Chưa bật tin nhắn. <Link href="/admin/settings/messaging" className="font-semibold underline">Mở thiết lập</Link> để chọn Zalo ZNS hoặc SMS brandname và soạn nội dung tin.</p>
      ) : (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">Nhà cung cấp: <strong>{setup.providerName}</strong> · <Link href="/admin/settings/messaging" className="text-blue-700 hover:underline">Thiết lập</Link></p>
      )}
      {notice ? <p role={notice.tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm font-semibold ${notice.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{notice.text}</p> : null}
      <FilterBar resultText={`${filtered.length} / ${rows.length} tin`}>
        <SearchField value={query} onChange={setQuery} placeholder="Số điện thoại, khách hàng, mã đơn, nội dung" />
        <SelectField label="Trạng thái" value={status} onChange={setStatus}><option value="">Tất cả</option><option value="SENT">Đã gửi</option><option value="QUEUED">Đang chờ</option><option value="FAILED">Lỗi</option><option value="SKIPPED">Bỏ qua</option></SelectField>
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Thời gian</th>
              <th className="px-4 py-3 font-semibold">Loại tin</th>
              <th className="px-4 py-3 font-semibold">Khách hàng</th>
              <th className="px-4 py-3 font-semibold">Nội dung</th>
              <th className="px-4 py-3 font-semibold">Trạng thái</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                <td className="whitespace-nowrap px-4 py-3">{timeText(row.sentAt || row.createdAt)}</td>
                <td className="px-4 py-3">{row.event}<p className="text-xs text-slate-500">{row.provider}{row.orderCode ? ` · ${row.orderCode}` : ""}</p></td>
                <td className="px-4 py-3">{row.customerName || "—"}<p className="font-mono text-xs text-slate-500">{maskPhone(row.phone)}</p></td>
                <td className="max-w-md px-4 py-3 text-slate-700">{row.content}{row.templateId ? <p className="text-xs text-slate-500">Mẫu ZNS {row.templateId}</p> : null}</td>
                <td className="px-4 py-3">{statusBadge(row.status)}{row.error ? <p className="mt-1 max-w-xs text-xs text-red-600">{row.error}</p> : null}</td>
                <td className="px-4 py-3 text-right">
                  {canWrite && (row.status === "FAILED" || row.status === "SKIPPED") ? <button type="button" disabled={busy} onClick={() => void retry(row)} className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 font-semibold hover:bg-slate-50"><RotateCcw className="size-4" />Gửi lại</button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có tin nhắn" description="Bật tin nhắn trong thiết lập. Tin cảm ơn được gửi tự động khi thanh toán đơn của khách có số điện thoại." /> : null}
      </DataPanel>
      {composing ? <ComposeModal onClose={() => setComposing(false)} onDone={(text) => { setComposing(false); setNotice({ tone: "ok", text }); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function ComposeModal({ onClose, onDone }: { onClose: () => void; onDone: (text: string) => void }) {
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    if (saving) return;
    setSaving(true);
    setError("");
    const result = await postMessage({ action: "send", phone, text }).catch(() => ({ error: "Mất kết nối, vui lòng thử lại.", data: {} as Record<string, unknown> }));
    setSaving(false);
    if (result.error) return setError(result.error);
    if (result.data.status === "SENT") onDone("Đã gửi tin.");
    else setError(`Tin chưa gửi được: ${String(result.data.error || "lỗi không rõ")}`);
  }

  return (
    <ModalShell title="Gửi tin" onClose={onClose} width="max-w-lg" footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void send()} disabled={saving || !phone.trim() || !text.trim()}>{saving ? "Đang gửi..." : "Gửi"}</Button></>}>
      <div className="grid gap-3 text-sm">
        <Field label="Số điện thoại di động"><input className={inputClass} value={phone} inputMode="tel" maxLength={20} placeholder="0912345678" onChange={(event) => setPhone(event.target.value)} autoFocus /></Field>
        <Field label="Nội dung"><textarea className={`${inputClass} min-h-24`} value={text} maxLength={459} onChange={(event) => setText(event.target.value)} /></Field>
        <p className="text-xs text-slate-500">{text.length}/459 ký tự. Với SMS brandname, nội dung phải trùng mẫu đã đăng ký với nhà mạng.</p>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
