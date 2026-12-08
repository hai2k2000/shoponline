"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, PlugZap } from "lucide-react";
import { AdminPage, Button, Field, inputClass, PageHeader, StatusBadge } from "@/components/admin/ui";

type SecretField = { key: string; label: string; secret?: boolean };
type Provider = { id: string; name: string; description: string; connected: boolean; secretFields: SecretField[] };
type Config = { sellerTaxCode: string; templateCode: string; series: string; invoiceType: "VAT" | "SALES"; vatRate: number };
type Initial = { provider: string; enabled: boolean; sandbox: boolean; config: Config; savedSecretKeys: string[]; secretsUnreadable: boolean };

export function EInvoiceSettingsClient({ providers, initial, canWrite }: { providers: Provider[]; initial: Initial; canWrite: boolean }) {
  const router = useRouter();
  const [provider, setProvider] = useState(initial.provider);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [sandbox, setSandbox] = useState(initial.sandbox);
  const [config, setConfig] = useState<Config>(initial.config);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const selected = providers.find((item) => item.id === provider) || null;
  const saved = provider === initial.provider ? initial.savedSecretKeys : [];

  async function post(body: unknown) {
    const response = await fetch("/api/admin/integrations/e-invoice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
    return response.ok ? { ok: true as const, message: data.message || "" } : { ok: false as const, message: data.error || "Không thể lưu thiết lập." };
  }

  async function save() {
    if (saving || !canWrite) return;
    setSaving(true);
    setMessage(null);
    const payload = Object.fromEntries((selected?.secretFields || []).map((field) => [field.key, field.key in secrets ? secrets[field.key] : null]));
    const result = await post({ action: "save", provider, enabled, sandbox, config, secrets: payload }).catch(() => ({ ok: false as const, message: "Mất kết nối, vui lòng thử lại." }));
    setSaving(false);
    setMessage({ tone: result.ok ? "ok" : "error", text: result.ok ? "Đã lưu thiết lập hóa đơn điện tử." : result.message });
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

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thiết lập / Hóa đơn điện tử"
        title="Hóa đơn điện tử"
        description="Kết nối nhà cung cấp hóa đơn điện tử để xuất hóa đơn từ đơn bán. Tài khoản, mật khẩu được mã hóa khi lưu và không hiển thị lại."
        action={canWrite ? <div className="flex gap-2"><Button variant="outline" onClick={() => void test()}><PlugZap className="mr-2 size-4" />Kiểm tra kết nối</Button><Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu"}</Button></div> : null}
      />
      {message ? <p role={message.tone === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm font-semibold ${message.tone === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{message.text}</p> : null}
      {initial.secretsUnreadable ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Không đọc được thông tin đăng nhập đã lưu (khóa mã hóa trên máy chủ đã đổi). Vui lòng nhập lại.</p> : null}

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-bold">Nhà cung cấp</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[{ id: "NONE", name: "Không dùng", description: "Không xuất hóa đơn điện tử.", connected: true, secretFields: [] }, ...providers].map((item) => (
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
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4" checked={enabled} disabled={!canWrite || provider === "NONE"} onChange={(event) => setEnabled(event.target.checked)} />Bật xuất hóa đơn điện tử</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={sandbox} disabled={!canWrite} onChange={(event) => setSandbox(event.target.checked)} />Dùng môi trường thử nghiệm của nhà cung cấp</label>
        </div>
      </section>

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-bold">Thông tin hóa đơn</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <Field label="Mã số thuế người bán"><input className={inputClass} value={config.sellerTaxCode} disabled={!canWrite} inputMode="numeric" maxLength={14} placeholder="0101234567" onChange={(event) => setConfig({ ...config, sellerTaxCode: event.target.value.replace(/[^\d-]/g, "") })} /></Field>
          <Field label="Loại hóa đơn">
            <select className={inputClass} value={config.invoiceType} disabled={!canWrite} onChange={(event) => setConfig({ ...config, invoiceType: event.target.value === "SALES" ? "SALES" : "VAT", templateCode: event.target.value === "SALES" ? "2" : "1" })}>
              <option value="VAT">Hóa đơn GTGT</option>
              <option value="SALES">Hóa đơn bán hàng</option>
            </select>
          </Field>
          <Field label="Mẫu số"><input className={inputClass} value={config.templateCode} disabled={!canWrite} maxLength={10} onChange={(event) => setConfig({ ...config, templateCode: event.target.value })} /></Field>
          <Field label="Ký hiệu"><input className={inputClass} value={config.series} disabled={!canWrite} maxLength={10} placeholder="C26TAA" onChange={(event) => setConfig({ ...config, series: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} /></Field>
          <Field label="Thuế suất GTGT">
            <select className={inputClass} value={config.vatRate} disabled={!canWrite || config.invoiceType === "SALES"} onChange={(event) => setConfig({ ...config, vatRate: Number(event.target.value) })}>
              {[0, 5, 8, 10].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
            </select>
          </Field>
        </div>
        <p className="text-xs text-slate-500">Giá bán trên đơn đã gồm thuế; hóa đơn GTGT tách tiền trước thuế và tiền thuế theo thuế suất. Mẫu số, ký hiệu lấy theo thông báo phát hành đã đăng ký với cơ quan thuế.</p>
      </section>

      {selected && selected.secretFields.length ? (
        <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-2 font-bold"><KeyRound className="size-4" />Tài khoản kết nối {selected.name}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {selected.secretFields.map((field) => (
              <Field key={field.key} label={field.label}>
                <input
                  className={inputClass}
                  type={field.secret ? "password" : "text"}
                  autoComplete="off"
                  disabled={!canWrite}
                  value={secrets[field.key] ?? ""}
                  placeholder={saved.includes(field.key) ? "Đã lưu. Nhập để thay đổi" : "Chưa nhập"}
                  onChange={(event) => setSecrets({ ...secrets, [field.key]: event.target.value })}
                />
              </Field>
            ))}
          </div>
          {saved.length ? <p className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="size-4" />Đã lưu {saved.length}/{selected.secretFields.length} thông tin đăng nhập.</p> : null}
          {!selected.connected ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Phần gọi API của {selected.name} sẽ được hoàn tất khi cửa hàng có tài khoản thử nghiệm. Trong lúc chờ, có thể dùng “Thử nghiệm nội bộ” để chạy thử quy trình xuất hóa đơn.</p> : null}
        </section>
      ) : null}
    </AdminPage>
  );
}
