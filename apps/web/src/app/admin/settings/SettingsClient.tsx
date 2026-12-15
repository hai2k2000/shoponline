"use client";

import { useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Building2, FileCheck2, Gift, History, Lock, Printer, QrCode, Search, ShoppingCart, Store, Users, MessageSquareText, Percent, Globe } from "lucide-react";
import { VIETQR_BANKS, bankName, vietQrImageUrl, vnDateText } from "@/lib/store-settings";
import { FEATURE_LABELS, hasFeature, type BusinessType } from "@/lib/business-types";

export type SettingsTab = "store" | "business-type" | "branches" | "sales" | "payment" | "loyalty" | "print" | "einvoice" | "messaging" | "surcharges" | "website" | "users" | "period-lock" | "audit" | "channels";

type Setting = {
  storeName: string;
  logo: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  shippingFee: number;
  bankBin: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  periodLockEnabled: boolean;
  periodLockDate: string;
  loyaltyEnabled: boolean;
  loyaltyEarnAmount: number;
  loyaltyPointValue: number;
  returnDays: number | null;
  allowOrderOutOfStock: boolean;
  businessType: string | null;
};

type MenuItem = { tab: SettingsTab; label: string; hint: string; keywords: string; icon: ComponentType<{ className?: string }> };

const menu: { group: string; items: MenuItem[] }[] = [
  { group: "Quản lý", items: [{ tab: "sales", label: "Bán hàng & kho", hint: "Phí giao hàng, đổi trả, tồn kho", keywords: "đơn hàng giao hàng phí ship tồn kho âm kho bán hàng đổi trả thời hạn trả hàng", icon: ShoppingCart }] },
  {
    group: "Tiện ích",
    items: [
      { tab: "payment", label: "Thanh toán mã QR", hint: "VietQR chuyển khoản", keywords: "vietqr ngân hàng chuyển khoản số tài khoản qr thanh toán", icon: QrCode },
      { tab: "loyalty", label: "Tích điểm", hint: "Điểm thưởng khách hàng", keywords: "tích điểm đổi điểm khách hàng thân thiết loyalty điểm thưởng", icon: Gift },
      { tab: "branches", label: "Chi nhánh", hint: "Cửa hàng, nhân viên theo chi nhánh", keywords: "chi nhánh cửa hàng cơ sở nhân viên", icon: Building2 },
      { tab: "surcharges", label: "Thu khác", hint: "Phí dịch vụ, phụ thu", keywords: "thu khác phí dịch vụ phụ thu service charge ngày lễ đóng gói", icon: Percent },
      { tab: "print", label: "Mẫu in", hint: "Hóa đơn, phiếu, khổ giấy", keywords: "mẫu in hóa đơn phiếu nhập phiếu thu chi khổ giấy k80 a4 in", icon: Printer },
      { tab: "einvoice", label: "Hóa đơn điện tử", hint: "Viettel, VNPT, MISA, BKAV", keywords: "hóa đơn điện tử einvoice viettel vnpt misa bkav mã số thuế ký hiệu", icon: FileCheck2 },
      { tab: "messaging", label: "Tin nhắn Zalo, SMS", hint: "Zalo ZNS, SMS brandname", keywords: "tin nhắn zalo zns sms brandname esms chăm sóc khách sinh nhật cảm ơn", icon: MessageSquareText },
    ],
  },
  {
    group: "Cửa hàng",
    items: [
      { tab: "store", label: "Thông tin cửa hàng", hint: "Tên, logo, liên hệ", keywords: "tên cửa hàng logo điện thoại email địa chỉ", icon: Store },
      { tab: "website", label: "Trang công khai", hint: "Ảnh, giới thiệu trang homestay", keywords: "trang công khai website ảnh homestay giới thiệu quy định khách xem", icon: Globe },
      { tab: "business-type", label: "Ngành kinh doanh", hint: "Bật gói tính năng theo ngành", keywords: "ngành kinh doanh fnb tạp hóa thời trang tính năng", icon: Store },
      { tab: "users", label: "Quản lý người dùng", hint: "Tài khoản, phân quyền", keywords: "người dùng nhân viên tài khoản vai trò phân quyền mật khẩu", icon: Users },
    ],
  },
  {
    group: "Dữ liệu",
    items: [
      { tab: "period-lock", label: "Khóa sổ", hint: "Chặn sửa giao dịch cũ", keywords: "khóa sổ chốt sổ báo cáo giao dịch", icon: Lock },
      { tab: "audit", label: "Lịch sử thao tác", hint: "Nhật ký nhân viên", keywords: "lịch sử thao tác nhật ký log audit", icon: History },
    ],
  },
];

const inputClass = "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-normal outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

export function SettingsClient({ tab, today, setting, sessionToken, notice, stats, businessTypes, canEditBusinessType }: {
  tab: SettingsTab;
  today: string;
  setting: Setting;
  sessionToken: string;
  notice: { tone: "success" | "error"; text: string } | null;
  stats: { activeUsers: number; todayLogs: number; printTemplates: number; branches: number; einvoice: string; messaging: string; surcharges: string };
  businessTypes: Record<string, BusinessType>;
  canEditBusinessType: boolean;
}) {
  const [query, setQuery] = useState("");
  const filteredMenu = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return menu;
    return menu
      .map((group) => ({ ...group, items: group.items.filter((item) => `${item.label} ${item.hint} ${item.keywords}`.toLowerCase().includes(term)) }))
      .filter((group) => group.items.length);
  }, [query]);
  const current = menu.flatMap((group) => group.items).find((item) => item.tab === tab)!;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-4 text-slate-950 sm:px-5 lg:px-6">
      <div className="mx-auto grid max-w-7xl gap-4">
        <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-700">Admin / Thiết lập</p>
            <h1 className="mt-1 text-xl font-semibold sm:text-2xl">Thiết lập</h1>
            <p className="mt-1 text-sm text-slate-600">Cấu hình cửa hàng, bán hàng, thanh toán và dữ liệu.</p>
          </div>
          <label className="relative w-full md:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm kiếm thiết lập" className={`${inputClass} pl-9`} aria-label="Tìm kiếm thiết lập" />
          </label>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <nav className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm lg:sticky lg:top-4" aria-label="Nhóm thiết lập">
            {filteredMenu.map((group) => (
              <div key={group.group} className="grid gap-1">
                <p className="px-2 text-xs font-semibold text-slate-500">{group.group}</p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.tab === tab;
                  return (
                    <a key={item.tab} href={`/admin/settings?tab=${item.tab}`} aria-current={active ? "page" : undefined} className={`flex items-center gap-2 rounded-md px-2 py-2 text-sm ${active ? "bg-teal-50 font-semibold text-teal-800" : "text-slate-700 hover:bg-slate-50"}`}>
                      <Icon className="size-4 shrink-0" />
                      {item.label}
                    </a>
                  );
                })}
              </div>
            ))}
            {!filteredMenu.length ? <p className="px-2 py-4 text-sm text-slate-500">Không tìm thấy thiết lập phù hợp.</p> : null}
          </nav>

          <section className="grid gap-4">
            {notice ? <p role="status" className={`rounded-lg border px-4 py-3 text-sm font-medium ${notice.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{notice.text}</p> : null}
            {tab === "channels" ? <LinkSection title="Kênh bán hàng" description="Cấu hình kênh, liên kết SKU và đồng bộ đơn hàng, tồn kho." stat="4 kênh" href="/admin/settings/channels" action="Mở kênh bán hàng" /> : null}
            {tab === "store" ? <StoreSection setting={setting} sessionToken={sessionToken} /> : null}
            {tab === "business-type" ? <BusinessTypeSection setting={setting} sessionToken={sessionToken} businessTypes={businessTypes} canEdit={canEditBusinessType} /> : null}
            {tab === "sales" ? <SalesSection setting={setting} sessionToken={sessionToken} /> : null}
            {tab === "payment" ? <PaymentSection setting={setting} sessionToken={sessionToken} /> : null}
            {tab === "loyalty" ? <LoyaltySection setting={setting} sessionToken={sessionToken} /> : null}
            {tab === "branches" ? <LinkSection title={current.label} description="Thêm các cửa hàng, gán nhân viên cho từng chi nhánh và chọn chi nhánh mặc định. Đơn hàng, ca thu ngân và phiếu thu chi được ghi theo chi nhánh đang làm việc." stat={`${stats.branches} chi nhánh đang hoạt động`} href="/admin/settings/branches" action="Mở chi nhánh" /> : null}
            {tab === "print" ? <LinkSection title={current.label} description="Soạn mẫu in cho hóa đơn bán hàng, đơn nhập, phiếu kho và phiếu thu chi: chọn khổ giấy (K80, K58, A5, A4), chèn thông tin bằng biến và xem trước trước khi lưu." stat={`${stats.printTemplates} mẫu in đã tạo`} href="/admin/settings/print-templates" action="Mở mẫu in" /> : null}
            {tab === "messaging" ? <LinkSection title={current.label} description="Chọn Zalo ZNS hoặc SMS brandname, nhập tài khoản kết nối và soạn nội dung tin cảm ơn sau mua hàng, chúc mừng sinh nhật. Xem các tin đã gửi ở Khách hàng › Tin nhắn." stat={stats.messaging} href="/admin/settings/messaging" action="Mở thiết lập tin nhắn" /> : null}
            {tab === "website" ? <LinkSection title={current.label} description="Ảnh (bộ ảnh đầu trang, ảnh từng hạng phòng, ảnh quanh khu vực), đoạn giới thiệu và quy định trên trang homestay khách xem khi mở tên miền." stat={hasFeature(setting.businessType, "rooms") ? "Đang bật cho ngành homestay" : "Chỉ dùng cho ngành Homestay / Lưu trú"} href="/admin/settings/website" action="Mở trang công khai" /> : null}
            {tab === "surcharges" ? <LinkSection title={current.label} description="Thiết lập phí dịch vụ, phụ thu ngày lễ, phí đóng gói... theo số tiền hoặc % tiền hàng. Khoản tự động được đưa sẵn vào hóa đơn ở thu ngân và phòng bàn, in trên hóa đơn và phiếu tạm tính." stat={stats.surcharges} href="/admin/settings/surcharges" action="Mở thiết lập thu khác" /> : null}
            {tab === "einvoice" ? <LinkSection title={current.label} description="Chọn nhà cung cấp hóa đơn điện tử, nhập mã số thuế, mẫu số, ký hiệu và tài khoản kết nối. Sau đó xuất hóa đơn từ đơn bán ở Tài chính › Hóa đơn điện tử." stat={stats.einvoice} href="/admin/settings/e-invoice" action="Mở thiết lập hóa đơn điện tử" /> : null}
            {tab === "users" ? <LinkSection title={current.label} description="Tạo tài khoản nhân viên, phân vai trò (quản lý, bán hàng, kho, kế toán, marketing), khóa tài khoản và đặt lại mật khẩu." stat={`${stats.activeUsers} tài khoản đang hoạt động`} href="/admin/users" action="Mở quản lý người dùng" /> : null}
            {tab === "period-lock" ? <PeriodLockSection setting={setting} sessionToken={sessionToken} today={today} /> : null}
            {tab === "audit" ? <LinkSection title={current.label} description="Rà soát thao tác của nhân viên theo từng tính năng: đăng nhập, thêm mới, cập nhật, xóa, xuất file, kèm địa chỉ IP và giá trị trước/sau khi sửa." stat={`${stats.todayLogs} thao tác trong 24 giờ qua`} href="/admin/audit" action="Mở lịch sử thao tác" /> : null}
          </section>
        </div>
      </div>
    </main>
  );
}

function BusinessTypeSection({ setting, sessionToken, businessTypes, canEdit }: { setting: Setting; sessionToken: string; businessTypes: Record<string, BusinessType>; canEdit: boolean }) {
  const [businessType, setBusinessType] = useState(setting.businessType || "");
  const selected = businessType ? businessTypes[businessType] : null;
  return <SettingsCard title="Ngành kinh doanh" description="Chọn gói tính năng cho cửa hàng. Chỉ ADMIN được thay đổi." sessionToken={sessionToken} section="business-type" disabled={!canEdit}>
    <Field label="Ngành"><select name="businessType" disabled={!canEdit} value={businessType} onChange={(event) => setBusinessType(event.target.value)} className={inputClass}><option value="">Tất cả tính năng</option>{Object.entries(businessTypes).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></Field>
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4"><p className="text-sm font-semibold">Tính năng sẽ bật</p><div className="mt-2 flex flex-wrap gap-2">{(businessType ? selected?.features || [] : Object.keys(FEATURE_LABELS)).map((feature) => <span key={feature} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">{FEATURE_LABELS[feature as keyof typeof FEATURE_LABELS]}</span>)}</div></div>
  </SettingsCard>;
}

function SettingsCard({ title, description, children, sessionToken, section, submitLabel = "Lưu", disabled = false }: { title: string; description: string; children: ReactNode; sessionToken: string; section: string; submitLabel?: string; disabled?: boolean }) {
  return (
    <form action="/api/admin/settings" method="post" className="grid gap-5 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <input type="hidden" name="sessionToken" value={sessionToken} />
      <input type="hidden" name="section" value={section} />
      <div>
        <h2 className="text-base font-semibold text-slate-950">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      </div>
      {children}
      <div className="flex justify-end border-t border-slate-100 pt-4">
        <button type="submit" disabled={disabled} className="rounded-md bg-gradient-to-r from-teal-700 via-cyan-600 to-teal-400 px-4 py-2 text-sm font-semibold text-white shadow-sm">{submitLabel}</button>
      </div>
    </form>
  );
}

function Field({ label, children, wide, hint }: { label: string; children: ReactNode; wide?: boolean; hint?: string }) {
  return (
    <label className={`grid gap-1 text-sm font-semibold text-slate-700 ${wide ? "md:col-span-2" : ""}`}>
      {label}
      {children}
      {hint ? <span className="text-xs font-normal text-slate-500">{hint}</span> : null}
    </label>
  );
}

function StoreSection({ setting, sessionToken }: { setting: Setting; sessionToken: string }) {
  return (
    <SettingsCard title="Thông tin cửa hàng" description="Tên, logo và thông tin liên hệ hiển thị trên hóa đơn, trang tra cứu đơn và website." sessionToken={sessionToken} section="store">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Tên cửa hàng *"><input required name="storeName" defaultValue={setting.storeName} className={inputClass} /></Field>
        <Field label="Logo URL"><input name="logo" defaultValue={setting.logo || ""} placeholder="https://..." className={inputClass} /></Field>
        <Field label="Số điện thoại"><input name="phone" defaultValue={setting.phone || ""} className={inputClass} /></Field>
        <Field label="Email"><input name="email" type="email" defaultValue={setting.email || ""} className={inputClass} /></Field>
        <Field label="Địa chỉ" wide><textarea name="address" rows={3} defaultValue={setting.address || ""} className="rounded-md border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" /></Field>
      </div>
    </SettingsCard>
  );
}

function SalesSection({ setting, sessionToken }: { setting: Setting; sessionToken: string }) {
  return (
    <SettingsCard title="Bán hàng & kho" description="Thiết lập áp dụng khi tạo đơn và xuất kho." sessionToken={sessionToken} section="sales">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Phí giao hàng mặc định (đ)" hint="Tự cộng vào đơn đặt từ website."><input name="shippingFee" type="number" min={0} step={1000} defaultValue={setting.shippingFee} className={inputClass} /></Field>
        <Field label="Thời hạn đổi trả (ngày)" hint="Tính từ ngày mua. Bỏ trống = không giới hạn. Quản lý vẫn cho trả quá hạn được."><input name="returnDays" type="number" min={0} max={3650} defaultValue={setting.returnDays ?? ""} placeholder="Không giới hạn" className={inputClass} /></Field>
      </div>
      <SettingRow title="Bán hàng khi hết tồn kho" description="Hệ thống luôn chặn bán, xuất kho khi số lượng tồn không đủ để tồn kho không bị âm." status="Không cho phép" />
      <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4">
        <span>
          <span className="block text-sm font-semibold text-slate-900">Cho phép đặt hàng khi hết tồn kho</span>
          <span className="block text-xs text-slate-500">Đơn đặt hàng giữ phần còn tồn, phần thiếu chờ nhập hàng về. Chỉ lập được hóa đơn khi đủ hàng.</span>
        </span>
        <input type="checkbox" name="allowOrderOutOfStock" defaultChecked={setting.allowOrderOutOfStock} className="size-5 accent-teal-700" />
      </label>
    </SettingsCard>
  );
}

function LoyaltySection({ setting, sessionToken }: { setting: Setting; sessionToken: string }) {
  const [earn, setEarn] = useState(setting.loyaltyEarnAmount);
  const [value, setValue] = useState(setting.loyaltyPointValue);
  const example = 500000;
  const examplePoints = Math.floor(example / Math.max(1, earn));
  return (
    <SettingsCard title="Tích điểm" description="Khách có hồ sơ được cộng điểm khi đơn hoàn thành và dùng điểm để trừ tiền khi mua tại quầy. Đơn bị trả thì điểm được hoàn lại." sessionToken={sessionToken} section="loyalty">
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" name="loyaltyEnabled" defaultChecked={setting.loyaltyEnabled} />Bật tích điểm cho khách hàng</label>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Số tiền để được 1 điểm (đ)" hint="Tính trên giá trị đơn, không gồm phí giao hàng."><input name="loyaltyEarnAmount" type="number" min={1000} step={1000} value={earn} onChange={(event) => setEarn(Number(event.target.value) || 0)} className={inputClass} /></Field>
        <Field label="Giá trị 1 điểm khi thanh toán (đ)"><input name="loyaltyPointValue" type="number" min={1} step={1} value={value} onChange={(event) => setValue(Number(event.target.value) || 0)} className={inputClass} /></Field>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">Ví dụ: đơn {example.toLocaleString("vi-VN")}đ được {examplePoints} điểm, đổi được {(examplePoints * value).toLocaleString("vi-VN")}đ ở lần mua sau ({earn ? ((value / earn) * 100).toFixed(1) : 0}% giá trị đơn).</p>
    </SettingsCard>
  );
}

function PaymentSection({ setting, sessionToken }: { setting: Setting; sessionToken: string }) {
  const [bankBin, setBankBin] = useState(setting.bankBin || "");
  const [account, setAccount] = useState(setting.bankAccountNumber || "");
  const [accountName, setAccountName] = useState(setting.bankAccountName || "");
  const preview = vietQrImageUrl({ bankBin: bankBin || null, bankAccountNumber: account.replace(/\s+/g, "") || null, bankAccountName: accountName.toUpperCase() || null }, { amount: 100000, addInfo: "DH000123" });
  return (
    <SettingsCard title="Thanh toán mã QR" description="Khách quét mã VietQR bằng app ngân hàng, số tiền và nội dung (mã đơn) được điền sẵn. Mã hiện ở chi tiết đơn hàng và trang tra cứu đơn khi đơn còn phải thu." sessionToken={sessionToken} section="payment">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="grid content-start gap-4">
          <Field label="Ngân hàng nhận tiền">
            <select name="bankBin" value={bankBin} onChange={(event) => setBankBin(event.target.value)} className={inputClass}>
              <option value="">Chưa thiết lập</option>
              {VIETQR_BANKS.map((bank) => <option key={bank.bin} value={bank.bin}>{bank.name}</option>)}
            </select>
          </Field>
          <Field label="Số tài khoản"><input name="bankAccountNumber" value={account} onChange={(event) => setAccount(event.target.value)} inputMode="numeric" autoComplete="off" className={inputClass} /></Field>
          <Field label="Tên chủ tài khoản" hint="Viết hoa không dấu, giống trên app ngân hàng."><input name="bankAccountName" value={accountName} onChange={(event) => setAccountName(event.target.value)} autoComplete="off" className={`${inputClass} uppercase`} /></Field>
        </div>
        <div className="grid content-start justify-items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-center">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- external VietQR image, sized by the service
            <img src={preview} alt={`Mã VietQR mẫu ${bankName(bankBin)}`} className="w-full max-w-52 rounded" />
          ) : (
            <div className="grid aspect-square w-full max-w-52 place-items-center rounded bg-white text-xs text-slate-400"><QrCode className="size-10" /></div>
          )}
          <p className="text-xs text-slate-500">{preview ? "Mã mẫu cho đơn 100.000 đ" : "Chọn ngân hàng và nhập số tài khoản để xem mã mẫu"}</p>
        </div>
      </div>
    </SettingsCard>
  );
}

function PeriodLockSection({ setting, sessionToken, today }: { setting: Setting; sessionToken: string; today: string }) {
  const [enabled, setEnabled] = useState(setting.periodLockEnabled);
  return (
    <SettingsCard title="Khóa sổ" description="Để đảm bảo tính chính xác của báo cáo, sau khi khóa sổ bạn không thể sửa, hủy hoặc lưu trữ chi phí, đơn nhập hàng, công nợ phát sinh đến hết ngày khóa sổ. Không áp dụng với đơn bán hàng." sessionToken={sessionToken} section="period-lock">
      <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4">
        <span>
          <span className="block text-sm font-semibold text-slate-900">Bật khóa sổ</span>
          <span className="block text-xs text-slate-500">{setting.periodLockEnabled && setting.periodLockDate ? `Đang khóa sổ đến hết ngày ${vnDateText(`${setting.periodLockDate}T00:00:00+07:00`)}.` : "Đang tắt."}</span>
        </span>
        <input type="checkbox" name="periodLockEnabled" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="size-5 accent-teal-700" />
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Khóa sổ đến hết ngày" hint="Không chọn được ngày trong tương lai."><input type="date" name="periodLockDate" max={today} defaultValue={setting.periodLockDate} disabled={!enabled} required={enabled} className={inputClass} /></Field>
      </div>
    </SettingsCard>
  );
}

function SettingRow({ title, description, status }: { title: string; description: string; status: string }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-4">
      <span>
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{description}</span>
      </span>
      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{status}</span>
    </div>
  );
}

function LinkSection({ title, description, stat, href, action }: { title: string; description: string; stat: string; href: string; action: string }) {
  return (
    <div className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-base font-semibold text-slate-950">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      </div>
      <p className="text-sm font-semibold text-slate-800">{stat}</p>
      <div><a href={href} className="inline-flex min-h-9 items-center rounded-md bg-gradient-to-r from-teal-700 via-cyan-600 to-teal-400 px-4 text-sm font-semibold text-white shadow-sm">{action}</a></div>
    </div>
  );
}
