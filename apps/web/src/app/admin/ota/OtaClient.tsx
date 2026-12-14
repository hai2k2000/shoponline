"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DownloadCloud, PlugZap, RefreshCw, Settings2, UploadCloud } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, inputClass, ModalShell, PageHeader, SelectField, StatusBadge, type Tone } from "@/components/admin/ui";

type Channel = { code: string; name: string; saved: boolean; enabled: boolean; provider: string; propertyId: string; savedSecrets: string[]; maps: Array<{ roomTypeId: string; otaRoomCode: string }>; autoSync: boolean; syncMinutes: number; lastPulledAt: string | null; lastPushedAt: string | null };
type Reservation = { id: string; channel: string; otaCode: string; status: string; error: string | null; guestName: string; checkIn: string; checkOut: string; otaRoomCode: string; amount: number; bookingCode: string | null; bookingStatus: string | null; updatedAt: string };
type Log = { id: string; channel: string; action: string; status: string; message: string; createdAt: string };
type RoomType = { id: string; name: string; code: string };

const PROVIDERS = [{ id: "MOCK", label: "Giả lập (thử quy trình, không gửi đi đâu)" }, { id: "LIVE", label: "Kết nối thật (cần tài khoản đối tác của kênh)" }];
const SECRET_FIELDS = [{ key: "username", label: "Tài khoản kết nối" }, { key: "apiKey", label: "Khóa API / mật khẩu kết nối" }];
const RES_STATUS: Record<string, [string, Tone]> = { IMPORTED: ["Đã nhận", "emerald"], FAILED: ["Lỗi", "red"], CANCELLED: ["Khách hủy", "slate"] };
const LOG_STATUS: Record<string, [string, Tone]> = { SUCCESS: ["Thành công", "emerald"], PARTIAL: ["Một phần", "amber"], FAILED: ["Lỗi", "red"] };
const ACTIONS: Record<string, string> = { TEST: "Kiểm tra", PUSH: "Đẩy phòng trống, giá", PULL: "Lấy đặt phòng" };
const actionClass = "inline-flex min-h-9 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50";
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" }) : "Chưa có");
const day = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

async function postOta(body: unknown): Promise<{ error: string | null; message?: string }> {
  const response = await fetch("/api/admin/ota", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) return { error: "Mất kết nối, vui lòng thử lại." };
  const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
  return response.ok ? { error: null, message: data.message } : { error: data.error || "Không thể xử lý kênh OTA." };
}

export function OtaClient({ channels, types, reservations, logs, canWrite }: { channels: Channel[]; types: RoomType[]; reservations: Reservation[]; logs: Log[]; canWrite: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Channel | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const typeName = new Map(types.map((type) => [type.id, type.name]));

  async function run(key: string, body: unknown) {
    if (busy) return;
    setBusy(key);
    setNotice(null);
    const result = await postOta(body);
    setBusy("");
    setNotice(result.error ? { ok: false, text: result.error } : { ok: true, text: result.message || "Đã xử lý." });
    router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader eyebrow="Admin / Bán hàng / Kênh OTA" title="Kênh OTA" description="Đẩy phòng trống và giá lên Booking.com, Agoda, Airbnb, Traveloka; nhận đặt phòng từ kênh vào Lễ tân. Chế độ Giả lập dùng để thử quy trình trước khi có tài khoản đối tác." />
      {notice ? <p role={notice.ok ? "status" : "alert"} className={`rounded-lg border px-4 py-3 text-sm font-semibold ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{notice.text}</p> : null}

      <DataPanel>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr><th className="px-4 py-3 font-semibold">Kênh</th><th className="px-4 py-3 font-semibold">Kết nối</th><th className="px-4 py-3 font-semibold">Hạng phòng ghép</th><th className="px-4 py-3 font-semibold">Đồng bộ</th><th className="px-4 py-3 text-right font-semibold">Thao tác</th></tr>
          </thead>
          <tbody>
            {channels.map((channel) => (
              <tr key={channel.code} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3"><strong>{channel.name}</strong><div className="mt-1">{channel.enabled ? <StatusBadge tone="emerald">Đang bật</StatusBadge> : <StatusBadge tone="slate">{channel.saved ? "Đang tắt" : "Chưa thiết lập"}</StatusBadge>}</div></td>
                <td className="px-4 py-3">{channel.provider === "MOCK" ? <StatusBadge tone="amber">Giả lập</StatusBadge> : <StatusBadge tone="blue">Kết nối thật</StatusBadge>}{channel.propertyId ? <p className="mt-1 text-xs text-slate-500">Mã chỗ nghỉ: {channel.propertyId}</p> : null}</td>
                <td className="px-4 py-3">{channel.maps.length ? channel.maps.map((map) => <p key={map.roomTypeId}>{typeName.get(map.roomTypeId) || "Hạng đã ngừng"} → <code className="text-xs">{map.otaRoomCode}</code></p>) : <span className="text-slate-500">Chưa ghép</span>}</td>
                <td className="px-4 py-3 text-xs text-slate-600"><p className="mb-1">{channel.autoSync ? <StatusBadge tone="emerald">Tự động mỗi {channel.syncMinutes} phút</StatusBadge> : <StatusBadge tone="slate">Đồng bộ bằng tay</StatusBadge>}</p><p>Đẩy phòng trống: {time(channel.lastPushedAt)}</p><p>Lấy đặt phòng: {time(channel.lastPulledAt)}</p></td>
                <td className="px-4 py-3">
                  {canWrite ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      <button type="button" className={actionClass} onClick={() => setEditing(channel)}><Settings2 className="size-4" />Thiết lập</button>
                      <button type="button" className={actionClass} disabled={!channel.saved || Boolean(busy)} onClick={() => void run(`test-${channel.code}`, { action: "test", code: channel.code })}><PlugZap className="size-4" />Kiểm tra</button>
                      <button type="button" className={actionClass} disabled={!channel.enabled || Boolean(busy)} onClick={() => void run(`push-${channel.code}`, { action: "push", code: channel.code })}><UploadCloud className="size-4" />{busy === `push-${channel.code}` ? "Đang đẩy..." : "Đẩy phòng trống, giá"}</button>
                      <button type="button" className={actionClass} disabled={!channel.enabled || Boolean(busy)} onClick={() => void run(`pull-${channel.code}`, { action: "pull", code: channel.code })}><DownloadCloud className="size-4" />{busy === `pull-${channel.code}` ? "Đang lấy..." : "Lấy đặt phòng"}</button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataPanel>

      <DataPanel>
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">Đặt phòng từ kênh</h2>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr><th className="px-4 py-3 font-semibold">Kênh, mã</th><th className="px-4 py-3 font-semibold">Khách</th><th className="px-4 py-3 font-semibold">Lưu trú</th><th className="px-4 py-3 text-right font-semibold">Khách trả trên kênh</th><th className="px-4 py-3 font-semibold">Trạng thái</th><th className="px-4 py-3 text-right font-semibold">Thao tác</th></tr>
          </thead>
          <tbody>
            {reservations.map((row) => {
              const [label, tone] = RES_STATUS[row.status] || [row.status, "slate"];
              return (
                <tr key={row.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3"><strong>{row.channel}</strong><p className="break-all text-xs text-slate-500">{row.otaCode}</p></td>
                  <td className="px-4 py-3">{row.guestName}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{day(row.checkIn)} → {day(row.checkOut)}<p className="text-xs text-slate-500">Mã phòng {row.otaRoomCode}</p></td>
                  <td className="px-4 py-3 text-right">{row.amount.toLocaleString("vi-VN")}</td>
                  <td className="px-4 py-3"><StatusBadge tone={tone}>{label}</StatusBadge>{row.bookingCode ? <p className="mt-1 text-xs text-slate-600">Đặt phòng {row.bookingCode}</p> : null}{row.error ? <p className="mt-1 max-w-xs text-xs text-red-700">{row.error}</p> : null}</td>
                  <td className="px-4 py-3 text-right">{canWrite && row.status === "FAILED" ? <button type="button" className={actionClass} disabled={Boolean(busy)} onClick={() => void run(`retry-${row.id}`, { action: "retry", id: row.id })}><RefreshCw className="size-4" />Xử lý lại</button> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!reservations.length ? <EmptyState title="Chưa có đặt phòng từ kênh" description="Bật kênh, ghép hạng phòng rồi bấm Lấy đặt phòng." /> : null}
      </DataPanel>

      <DataPanel>
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">Nhật ký đồng bộ</h2>
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3 font-semibold">Thời gian</th><th className="px-4 py-3 font-semibold">Kênh</th><th className="px-4 py-3 font-semibold">Thao tác</th><th className="px-4 py-3 font-semibold">Kết quả</th></tr></thead>
          <tbody>
            {logs.map((log) => {
              const [label, tone] = LOG_STATUS[log.status] || [log.status, "slate"];
              return <tr key={log.id} className="border-t border-slate-100 align-top"><td className="px-4 py-3 whitespace-nowrap">{time(log.createdAt)}</td><td className="px-4 py-3">{log.channel}</td><td className="px-4 py-3 whitespace-nowrap">{ACTIONS[log.action] || log.action}</td><td className="px-4 py-3"><StatusBadge tone={tone}>{label}</StatusBadge><p className="mt-1">{log.message}</p></td></tr>;
            })}
          </tbody>
        </table>
        {!logs.length ? <EmptyState title="Chưa có nhật ký" description="Mỗi lần kiểm tra, đẩy phòng trống hoặc lấy đặt phòng đều được ghi lại ở đây." /> : null}
      </DataPanel>

      {editing ? <ChannelModal channel={editing} types={types} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setNotice({ ok: true, text: `Đã lưu thiết lập ${editing.name}.` }); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function ChannelModal({ channel, types, onClose, onSaved }: { channel: Channel; types: RoomType[]; onClose: () => void; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(channel.enabled);
  const [provider, setProvider] = useState(channel.provider);
  const [propertyId, setPropertyId] = useState(channel.propertyId);
  const [autoSync, setAutoSync] = useState(channel.autoSync);
  const [syncMinutes, setSyncMinutes] = useState(String(channel.syncMinutes));
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [codes, setCodes] = useState<Record<string, string>>(() => Object.fromEntries(types.map((type) => [type.id, channel.maps.find((map) => map.roomTypeId === type.id)?.otaRoomCode || ""])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    const maps = types.map((type) => ({ roomTypeId: type.id, otaRoomCode: codes[type.id].trim() })).filter((map) => map.otaRoomCode);
    if (enabled && !maps.length) return setError("Ghép ít nhất một hạng phòng trước khi bật kênh.");
    if (autoSync && !enabled) return setError("Bật kênh trước khi bật đồng bộ tự động.");
    const minutes = Number(syncMinutes);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) return setError("Chu kỳ đồng bộ từ 5 đến 1440 phút.");
    setSaving(true);
    setError("");
    const result = await postOta({ action: "save", code: channel.code, enabled, provider, autoSync, syncMinutes: minutes, propertyId: propertyId.trim() || null, secrets: Object.fromEntries(SECRET_FIELDS.map((field) => [field.key, field.key in secrets ? secrets[field.key] : null])), maps });
    setSaving(false);
    if (result.error) setError(result.error);
    else onSaved();
  }

  return (
    <ModalShell title={`Thiết lập ${channel.name}`} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-4 text-sm">
        <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />Bật kênh</label>
        <div className="grid grid-cols-1 items-end gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_10rem]">
          <label className="inline-flex items-center gap-2 font-semibold"><input type="checkbox" checked={autoSync} onChange={(event) => setAutoSync(event.target.checked)} />Đồng bộ tự động (lấy đặt phòng, đẩy phòng trống và giá)</label>
          <Field label="Chu kỳ (phút)"><input className={inputClass} type="number" min={5} max={1440} value={syncMinutes} onChange={(event) => setSyncMinutes(event.target.value)} /></Field>
          <p className="text-xs text-slate-500 sm:col-span-2">Đặt phòng thay đổi ở Lễ tân (đặt mới, sửa, hủy, trả phòng) cũng đẩy phòng trống lên kênh ngay. Đặt phòng nhận tự động ghi dưới tên người bật đồng bộ tự động.</p>
        </div>
        <SelectField label="Kiểu kết nối" value={provider} onChange={setProvider}>{PROVIDERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</SelectField>
        {provider === "LIVE" ? <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">Kết nối thật cần tài khoản đối tác kết nối (Connectivity Partner / API) do {channel.name} cấp. Khi chưa có, mọi thao tác đồng bộ sẽ báo lỗi; dùng chế độ Giả lập để thử quy trình.</p> : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="Mã chỗ nghỉ trên kênh"><input className={inputClass} value={propertyId} maxLength={60} onChange={(event) => setPropertyId(event.target.value)} placeholder="VD 1234567" /></Field>
          {SECRET_FIELDS.map((field) => (
            <Field key={field.key} label={field.label}>
              <input className={inputClass} type="password" autoComplete="new-password" value={secrets[field.key] ?? ""} maxLength={300} onChange={(event) => setSecrets({ ...secrets, [field.key]: event.target.value })} placeholder={channel.savedSecrets.includes(field.key) ? "Đã lưu, để trống = giữ nguyên" : "Chưa có"} />
            </Field>
          ))}
        </div>
        <fieldset className="grid gap-2">
          <legend className="font-semibold">Ghép hạng phòng với mã loại phòng trên kênh</legend>
          {types.map((type) => (
            <div key={type.id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_14rem]">
              <span>{type.name} <span className="text-xs text-slate-500">({type.code})</span></span>
              <input className={inputClass} value={codes[type.id]} maxLength={60} aria-label={`Mã phòng ${channel.name} của ${type.name}`} placeholder="Để trống = không bán trên kênh" onChange={(event) => setCodes({ ...codes, [type.id]: event.target.value })} />
            </div>
          ))}
          {!types.length ? <p className="text-slate-500">Chưa có hạng phòng: tạo ở màn Phòng lưu trú trước.</p> : null}
        </fieldset>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
