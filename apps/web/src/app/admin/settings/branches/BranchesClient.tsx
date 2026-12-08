"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, StatusBadge } from "@/components/admin/ui";

type BranchRow = { id: string; name: string; code: string | null; address: string | null; phone: string | null; isDefault: boolean; userIds: string[]; openShifts: number; monthOrders: number; monthSales: number };
type UserOption = { id: string; name: string; role: string };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const ROLE: Record<string, string> = { ADMIN: "Quản trị", MANAGER: "Quản lý", SALES: "Bán hàng", WAREHOUSE: "Kho", ACCOUNTANT: "Kế toán", MARKETING: "Marketing" };

async function post(body: unknown) {
  try {
    const response = await fetch("/api/admin/branches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? null : data.error || "Không thể lưu.";
  } catch {
    return "Mất kết nối, vui lòng thử lại.";
  }
}

export function BranchesClient({ rows, users, canWrite }: { rows: BranchRow[]; users: UserOption[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<BranchRow | "new" | null>(null);
  const [error, setError] = useState("");
  const term = query.trim().toLowerCase();
  const visible = rows.filter((row) => !term || [row.name, row.code || "", row.address || ""].some((value) => value.toLowerCase().includes(term)));
  const userName = new Map(users.map((user) => [user.id, user.name]));

  async function act(body: unknown, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setError("");
    const failed = await post(body);
    if (failed) setError(failed);
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thiết lập / Chi nhánh"
        title="Chi nhánh"
        description="Quản lý các cửa hàng. Đơn hàng, ca thu ngân và phiếu thu chi được gắn với chi nhánh đang làm việc (chọn ở thanh bên trái). Nhân viên không gán chi nhánh nào được làm việc ở mọi chi nhánh."
        action={canWrite ? <Button onClick={() => setEditing("new")}><Plus className="mr-2 size-4" />Thêm chi nhánh</Button> : null}
      />
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
      <FilterBar resultText={`${visible.length} / ${rows.length} chi nhánh`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên, mã, địa chỉ" />
      </FilterBar>
      <DataPanel>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr><th className="px-4 py-3">Chi nhánh</th><th className="px-4 py-3">Liên hệ</th><th className="px-4 py-3">Nhân viên</th><th className="px-4 py-3 text-right">Doanh thu tháng này</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3"><strong>{row.name}</strong>{row.code ? <p className="font-mono text-xs text-slate-500">{row.code}</p> : null}</td>
                <td className="px-4 py-3">{row.address || "-"}{row.phone ? <p className="text-xs text-slate-500">{row.phone}</p> : null}</td>
                <td className="px-4 py-3">{row.userIds.length ? row.userIds.map((id) => userName.get(id)).filter(Boolean).join(", ") : <span className="text-slate-500">Tất cả nhân viên</span>}</td>
                <td className="px-4 py-3 text-right">{money(row.monthSales)}<p className="text-xs text-slate-500">{row.monthOrders} đơn</p></td>
                <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{row.isDefault ? <StatusBadge tone="emerald">Mặc định</StatusBadge> : <StatusBadge tone="blue">Hoạt động</StatusBadge>}{row.openShifts ? <StatusBadge tone="amber">{row.openShifts} ca đang mở</StatusBadge> : null}</div></td>
                <td className="px-4 py-3">
                  {canWrite ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" onClick={() => setEditing(row)}>Sửa</Button>
                      {!row.isDefault ? <Button variant="outline" onClick={() => void act({ action: "default", id: row.id })}>Đặt mặc định</Button> : null}
                      {!row.isDefault ? <button type="button" onClick={() => void act({ action: "archive", id: row.id }, `Ngừng hoạt động chi nhánh "${row.name}"? Đơn và phiếu cũ vẫn giữ nguyên.`)} className="inline-flex min-h-9 items-center rounded-md border border-red-200 bg-white px-3 text-sm font-semibold text-red-700 hover:bg-red-50">Ngừng</button> : null}
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? <EmptyState title="Chưa có chi nhánh" description="Thêm chi nhánh đầu tiên cho cửa hàng." /> : null}
      </DataPanel>
      {editing ? <BranchModal row={editing === "new" ? null : editing} users={users} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} /> : null}
    </AdminPage>
  );
}

function BranchModal({ row, users, onClose, onSaved }: { row: BranchRow | null; users: UserOption[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name || "");
  const [code, setCode] = useState(row?.code || "");
  const [address, setAddress] = useState(row?.address || "");
  const [phone, setPhone] = useState(row?.phone || "");
  const [userIds, setUserIds] = useState<Set<string>>(() => new Set(row?.userIds || []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (busy) return;
    if (!name.trim()) return setError("Nhập tên chi nhánh.");
    setBusy(true);
    setError("");
    const failed = await post({ action: "save", id: row?.id || null, name: name.trim(), code: code.trim() || null, address: address.trim() || null, phone: phone.trim() || null, userIds: [...userIds] });
    setBusy(false);
    if (failed) setError(failed);
    else onSaved();
  }

  return (
    <ModalShell title={row ? `Sửa ${row.name}` : "Thêm chi nhánh"} onClose={onClose} width="max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Huỷ</Button><Button onClick={() => void save()} disabled={busy}>{busy ? "Đang lưu..." : "Lưu"}</Button></>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <Field label="Tên chi nhánh *"><input className={`${inputClass} w-full`} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Mã chi nhánh"><input className={`${inputClass} w-full`} value={code} maxLength={20} onChange={(event) => setCode(event.target.value)} placeholder="CN02" /></Field>
        <Field label="Địa chỉ" wide><input className={`${inputClass} w-full`} value={address} maxLength={200} onChange={(event) => setAddress(event.target.value)} /></Field>
        <Field label="Điện thoại"><input className={`${inputClass} w-full`} value={phone} maxLength={20} inputMode="tel" onChange={(event) => setPhone(event.target.value)} /></Field>
        <fieldset className="grid gap-2 md:col-span-2">
          <legend className="mb-1 font-semibold text-slate-700">Nhân viên làm việc tại chi nhánh</legend>
          <p className="text-xs text-slate-500">Nhân viên không được chọn ở chi nhánh nào sẽ làm việc được ở mọi chi nhánh. Quản trị luôn thấy mọi chi nhánh.</p>
          <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
            {users.map((user) => (
              <label key={user.id} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-slate-50">
                <input type="checkbox" className="size-4" checked={userIds.has(user.id)} onChange={(event) => setUserIds((current) => { const next = new Set(current); if (event.target.checked) next.add(user.id); else next.delete(user.id); return next; })} />
                <span>{user.name} <span className="text-xs text-slate-500">{ROLE[user.role] || user.role}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700 md:col-span-2">{error}</p> : null}
      </div>
    </ModalShell>
  );
}
