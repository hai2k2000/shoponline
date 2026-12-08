"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { AdminPage, Button, DataPanel, EmptyState, Field, FilterBar, inputClass, ModalShell, PageHeader, SearchField, SelectField, StatusBadge } from "@/components/admin/ui";
import { DEFAULT_TEMPLATES, PAPER_SIZES, paperSize, PRINT_TYPES, PRINT_VARIABLES, renderTemplate, sampleData, sanitizeTemplate, type PrintType } from "@/lib/print-templates";

type TemplateRow = { id: string; type: string; name: string; paperSize: string; content: string; isDefault: boolean; updatedAt: string };
type Draft = { id: string | null; type: PrintType; name: string; paperSize: string; content: string; isDefault: boolean };

const typeLabel = (type: string) => PRINT_TYPES.find((item) => item.value === type)?.label || type;

export function PrintTemplatesClient({ templates, canWrite }: { templates: TemplateRow[]; canWrite: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");

  const filtered = templates.filter((row) => (!type || row.type === type) && (!query.trim() || row.name.toLowerCase().includes(query.trim().toLowerCase())));
  const missing = PRINT_TYPES.filter((item) => !templates.some((row) => row.type === item.value));

  function create(printType: PrintType) {
    const base = DEFAULT_TEMPLATES[printType];
    setDraft({ id: null, type: printType, name: base.name, paperSize: base.paperSize, content: base.content, isDefault: !templates.some((row) => row.type === printType) });
  }

  async function act(body: Record<string, unknown>, question?: string) {
    if (question && !confirm(question)) return;
    setError("");
    const response = await fetch("/api/admin/print-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) setError(data.error || "Không thể cập nhật mẫu in.");
    else router.refresh();
  }

  return (
    <AdminPage>
      <PageHeader
        eyebrow="Admin / Thiết lập / Mẫu in"
        title="Mẫu in"
        description="Soạn mẫu cho hóa đơn, đơn nhập, phiếu kho và phiếu thu chi. Loại chứng từ nào chưa có mẫu sẽ in bằng mẫu gốc của hệ thống."
        action={canWrite ? <Button onClick={() => create((type as PrintType) || "ORDER")}><Plus className="mr-2 size-4" />Thêm mẫu in</Button> : null}
      />

      {missing.length ? (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          Đang dùng mẫu gốc cho: {missing.map((item) => item.label).join(", ")}.
          {canWrite ? <> Bấm <strong>Thêm mẫu in</strong> để chỉnh theo cửa hàng.</> : null}
        </div>
      ) : null}
      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}

      <FilterBar resultText={`${filtered.length} / ${templates.length} mẫu`}>
        <SearchField value={query} onChange={setQuery} placeholder="Tên mẫu in" />
        <SelectField label="Loại chứng từ" value={type} onChange={setType}>
          <option value="">Tất cả</option>
          {PRINT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </SelectField>
      </FilterBar>

      <DataPanel>
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Tên mẫu</th>
              <th className="px-4 py-3 font-semibold">Loại chứng từ</th>
              <th className="px-4 py-3 font-semibold">Khổ giấy</th>
              <th className="px-4 py-3 font-semibold">Cập nhật</th>
              <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold">{row.name} {row.isDefault ? <StatusBadge tone="emerald">Mặc định</StatusBadge> : null}</td>
                <td className="px-4 py-3">{typeLabel(row.type)}</td>
                <td className="px-4 py-3">{row.paperSize}</td>
                <td className="px-4 py-3">{new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(row.updatedAt))}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    {canWrite ? <Button variant="outline" onClick={() => setDraft({ id: row.id, type: row.type as PrintType, name: row.name, paperSize: row.paperSize, content: row.content, isDefault: row.isDefault })}>Sửa</Button> : null}
                    {canWrite && !row.isDefault ? <Button variant="outline" onClick={() => act({ action: "default", id: row.id })}>Đặt mặc định</Button> : null}
                    {canWrite ? <Button tone="red" onClick={() => act({ action: "delete", id: row.id }, `Xóa mẫu in "${row.name}"?`)}>Xóa</Button> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length ? <EmptyState title="Chưa có mẫu in" description="Hệ thống đang in bằng mẫu gốc. Thêm mẫu để đổi khổ giấy, logo, nội dung theo cửa hàng." /> : null}
      </DataPanel>

      {draft ? <TemplateEditor draft={draft} locked={Boolean(draft.id)} onClose={() => setDraft(null)} /> : null}
    </AdminPage>
  );
}

function TemplateEditor({ draft, locked, onClose }: { draft: Draft; locked: boolean; onClose: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState(draft);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const variables = PRINT_VARIABLES[value.type];
  const paper = paperSize(value.paperSize);
  const preview = useMemo(() => {
    const body = renderTemplate(sanitizeTemplate(value.content), sampleData(value.type));
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}.sheet{width:${paper.width};margin:0 auto;padding:8px}</style></head><body><div class="sheet">${body}</div></body></html>`;
  }, [paper.width, value.content, value.type]);

  function insert(text: string) {
    const element = textarea.current;
    if (!element) return setValue({ ...value, content: value.content + text });
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const next = value.content.slice(0, start) + text + value.content.slice(end);
    setValue({ ...value, content: next });
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start + text.length, start + text.length);
    });
  }

  function changeType(next: PrintType) {
    const base = DEFAULT_TEMPLATES[next];
    setValue({ ...value, type: next, name: base.name, paperSize: base.paperSize, content: base.content });
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/print-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", ...value }) });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Không thể lưu mẫu in.");
      onClose();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể lưu mẫu in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title={draft.id ? `Sửa mẫu in: ${draft.name}` : "Thêm mẫu in"}
      onClose={onClose}
      width="max-w-7xl"
      footer={
        <>
          <Button variant="outline" onClick={() => { if (confirm("Thay nội dung bằng mẫu gốc của hệ thống?")) setValue({ ...value, content: DEFAULT_TEMPLATES[value.type].content }); }}>Khôi phục mẫu gốc</Button>
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button disabled={busy} onClick={save}>Lưu mẫu in</Button>
        </>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-3">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label="Tên mẫu"><input className={`${inputClass} w-full min-w-0`} value={value.name} maxLength={80} onChange={(event) => setValue({ ...value, name: event.target.value })} /></Field>
            <Field label="Loại chứng từ">
              <select className={`${inputClass} w-full min-w-0`} value={value.type} disabled={locked} onChange={(event) => changeType(event.target.value as PrintType)}>
                {PRINT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </Field>
            <Field label="Khổ giấy">
              <select className={`${inputClass} w-full min-w-0`} value={value.paperSize} onChange={(event) => setValue({ ...value, paperSize: event.target.value })}>
                {PAPER_SIZES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={value.isDefault} onChange={(event) => setValue({ ...value, isDefault: event.target.checked })} />Dùng làm mẫu mặc định khi in</label>
          <Field label="Nội dung (HTML)">
            <textarea ref={textarea} className="min-h-[360px] rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs leading-5 outline-none focus:border-slate-500" spellCheck={false} value={value.content} onChange={(event) => setValue({ ...value, content: event.target.value })} />
          </Field>
          <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-600">Bấm để chèn biến vào vị trí con trỏ</p>
            <div className="flex flex-wrap gap-1.5">
              {variables.fields.map((item) => (
                <button key={item.key} type="button" title={`{${item.key}}`} onClick={() => insert(`{${item.key}}`)} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs hover:border-teal-400 hover:text-teal-800">{item.label}</button>
              ))}
            </div>
            {variables.items.length ? (
              <>
                <p className="mt-1 text-xs font-semibold text-slate-600">Dòng hàng hóa: đặt trong <code className="rounded bg-white px-1">{"{#items}"}</code> … <code className="rounded bg-white px-1">{"{/items}"}</code></p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => insert("{#items}\n\n{/items}")} className="rounded-md border border-teal-300 bg-white px-2 py-1 text-xs font-semibold text-teal-800">Khối lặp hàng hóa</button>
                  {variables.items.map((item) => (
                    <button key={item.key} type="button" title={`{${item.key}}`} onClick={() => insert(`{${item.key}}`)} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs hover:border-teal-400 hover:text-teal-800">{item.label}</button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
          {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">{error}</p> : null}
        </div>
        <div className="grid content-start gap-2">
          <p className="text-sm font-semibold text-slate-700">Xem trước với dữ liệu mẫu · {paper.label}</p>
          <div className="overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-3">
            <iframe title="Xem trước mẫu in" sandbox="" srcDoc={preview} className="mx-auto block h-[560px] rounded bg-white shadow" style={{ width: paper.value === "K80" ? "80mm" : paper.value === "K58" ? "58mm" : "100%" }} />
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
