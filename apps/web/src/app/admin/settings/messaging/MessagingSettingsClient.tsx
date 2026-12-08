"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, PlugZap } from "lucide-react";
import { AdminPage, Button, Field, inputClass, PageHeader, StatusBadge } from "@/components/admin/ui";

type SecretField = { key: string; label: string; secret?: boolean };
type Provider = { id: string; name: string; channel: string; description: string; connected: boolean; secretFields: SecretField[]; configFields: Array<{ key: string; label: string; placeholder?: string }> };
type EventInfo = { id: string; label: string; hint: string; defaultText: string };
type Rule = { enabled: boolean; text: string; znsTemplateId: string };
type Initial = { provider: string; enabled: boolean; sandbox: boolean; providerConfig: Record<string, string>; events: Record<string, Rule>; savedSecretKeys: string[]; secretsUnreadable: boolean };

const VARIABLES = ["{Ten_Cua_Hang}", "{Ten_Khach}", "{Ma_Don}", "{Tong_Tien}", "{Diem}"];

export function MessagingSettingsClient({ providers, events, initial, canWrite }: { providers: Provider[]; events: EventInfo[]; initial: Initial; canWrite: boolean }) {
  const router = useRouter();
  const [provider, setProvider] = useState(initial.provider);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [sandbox, setSandbox] = useState(initial.sandbox);
  const [providerConfig, setProviderConfig] = useState<Record<string, string>>(initial.providerConfig);
  const [rules, setRules] = useState<Record<string, Rule>>(initial.events);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const selected = providers.find((item) => item.id === provider) || null;
  const saved = provider === initial.provider ? initial.savedSecretKeys : [];
  const isZns = selected?.channel === "ZNS";

  async function post(body: unknown) {
    const response = await fetch("/api/admin/integrations/messaging", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
    return response.ok ? { ok: true as const, message: data.message || "" } : { ok: false as const, message: data.error || "Không thể lưu thiết lập." };
  }

  async function save() {
    if (saving || !canWrite) return;
    setSaving(true);
    setMessage(null);
    const payload = Object.fromEntries((selected?.secretFields || []).map((field) => [field.key, field.key in secrets ? secrets[field.key] : null]));
    const result = await post({ action: "save", provider, enabled, sandbox, providerConfig, events: rules, secrets: payload }).catch(() => ({ ok: false as const, message: "Mất kết nối, vui lòng thử lại." }));
    setSaving(false);
    setMessage({ tone: result.ok ? "ok" : "error", text: result.ok ? "Đã lưu thiết lập tin nhắn." : result.message });
    if (result.ok) {
      setSecrets({});
      router.refresh();
    }
  }

  async function test() {
    setMessage(null);
    const result = await post({ action: "test" }).catch(() => ({ ok: false as const, message: "Mất kết nối, vui lòng thử lại." }));
    setMessage({ tone: result.ok ? "ok" : "error", text: result.message || "Kết nối thành công." });
  }

  const setRule = (id: string, patch: Partial<Rule>) => setRules({ ...rules, [id]: { ...rules[id], ...patch } });

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thiết lập / Tin nhắn Zalo, SMS"
        title="Tin nhắn Zalo, SMS"
        description="Gửi tin Zalo ZNS hoặc SMS brandname cho khách: cảm ơn sau khi mua hàng, chúc mừng sinh nhật. Khóa API được mã hóa khi lưu và không hiển thị lại."
        action={canWrite ? <div className="flex gap-2"><Button variant="outline" onClick={() => void test()}><PlugZap className="mr-2 size-4" />Kiểm tra kết nối</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></div> : null}
      />
      {message ? <p role={message.tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm font-semibold ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{message.text}</p> : null}
      {initial.secretsUnreadable ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Không đọc được khóa API đã lưu (khóa mã hóa trên máy chủ đã đổi). Vui lòng nhập lại.</p> : null}

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-bold">Nhà cung cấp</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {[{ id: "NONE", name: "Không dùng", channel: "", description: "Không gửi tin nhắn cho khách.", connected: true, secretFields: [], configFields: [] }, ...providers].map((item) => (
            <label key={item.id} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${provider === item.id ? "border-blue-500 bg-blue-50/50 ring-1 ring-blue-200" : "border-slate-200 hover:bg-slate-50"}`}>
              <input type="radio" name="provider" className="mt-1" checked={provider === item.id} disabled={!canWrite} onChange={() => { setProvider(item.id); if (item.id === "NONE") setEnabled(false); }} />
              <span className="grid gap-1">
                <span className="flex flex-wrap items-center gap-2 font-semibold">{item.name}{item.id !== "NONE" ? item.connected ? <StatusBadge tone="emerald">Sẵn sàng</StatusBadge> : <StatusBadge tone="amber">Cần tài khoản</StatusBadge> : null}</span>
                <span className="text-xs text-slate-500">{item.description}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4" checked={enabled} disabled={!canWrite || provider === "NONE"} onChange={(event) => setEnabled(event.target.checked)} />Bật gửi tin nhắn</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={sandbox} disabled={!canWrite} onChange={(event) => setSandbox(event.target.checked)} />Dùng môi trường thử nghiệm của nhà cung cấp</label>
        </div>
      </section>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Tin tự động</h2>
          <p className="text-xs text-slate-500">Biến dùng được: {VARIABLES.map((name) => <code key={name} className="mr-1 rounded bg-slate-100 px-1">{name}</code>)}</p>
        </div>
        {events.map((event) => {
          const rule = rules[event.id];
          return (
            <div key={event.id} className="grid gap-3 rounded-lg border border-slate-200 p-3">
              <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4" checked={rule.enabled} disabled={!canWrite} onChange={(e) => setRule(event.id, { enabled: e.target.checked })} />{event.label}</label>
              <p className="text-xs text-slate-500">{event.hint}</p>
              {isZns ? (
                <Field label="Mã mẫu ZNS (template ID)"><input className={inputClass} value={rule.znsTemplateId} disabled={!canWrite} maxLength={30} placeholder="Ví dụ 312345" onChange={(e) => setRule(event.id, { znsTemplateId: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") })} /></Field>
              ) : null}
              <Field label={isZns ? "Nội dung tham khảo (ZNS gửi theo mẫu đã duyệt, các biến được truyền làm tham số)" : "Nội dung tin"}>
                <textarea className={`${inputClass} min-h-20`} value={rule.text} disabled={!canWrite} maxLength={459} onChange={(e) => setRule(event.id, { text: e.target.value })} />
              </Field>
              <div className="flex justify-between text-xs text-slate-500">
                <span>{rule.text.length}/459 ký tự{!isZns && rule.text.length > 160 ? ` · ${Math.ceil(rule.text.length / 153)} tin SMS` : ""}</span>
                {canWrite && rule.text !== event.defaultText ? <button type="button" className="text-blue-700 hover:underline" onClick={() => setRule(event.id, { text: event.defaultText })}>Dùng nội dung mặc định</button> : null}
              </div>
            </div>
          );
        })}
        <p className="text-xs text-slate-500">SMS nên viết không dấu để không bị tính gấp đôi. Nội dung SMS chăm sóc khách phải trùng mẫu đã đăng ký với nhà mạng. Xem tin đã gửi ở <Link href="/admin/messages" className="font-semibold text-blue-700 hover:underline">Khách hàng › Tin nhắn Zalo, SMS</Link>.</p>
      </section>

      {selected && (selected.secretFields.length || selected.configFields.length) ? (
        <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-2 font-bold"><KeyRound className="size-4" />Tài khoản kết nối {selected.name}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {selected.configFields.map((field) => (
              <Field key={field.key} label={field.label}><input className={inputClass} value={providerConfig[field.key] || ""} disabled={!canWrite} maxLength={60} placeholder={field.placeholder} onChange={(event) => setProviderConfig({ ...providerConfig, [field.key]: event.target.value })} /></Field>
            ))}
            {selected.secretFields.map((field) => (
              <Field key={field.key} label={field.label}>
                <input className={inputClass} type={field.secret ? "password" : "text"} autoComplete="off" disabled={!canWrite} value={secrets[field.key] ?? ""} placeholder={saved.includes(field.key) ? "Đã lưu. Nhập để thay đổi" : "Chưa nhập"} onChange={(event) => setSecrets({ ...secrets, [field.key]: event.target.value })} />
              </Field>
            ))}
          </div>
          {saved.length ? <p className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="size-4" />Đã lưu {saved.length}/{selected.secretFields.length} khóa kết nối.</p> : null}
          {!selected.connected ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Phần gọi API của {selected.name} sẽ được hoàn tất khi cửa hàng có tài khoản. Trong lúc chờ, có thể dùng “Hộp thư thử nghiệm” để chạy thử nội dung và quy trình gửi.</p> : null}
        </section>
      ) : null}
    </AdminPage>
  );
}
