"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Plus, Trash2, Upload } from "lucide-react";
import { Button, Field, inputClass, ModalShell, StatusBadge } from "@/components/admin/ui";

export type UnitRow = { id: string; name: string; conversion: number; salePrice: number; sku: string | null };
export type VariantProduct = { id: string; name: string; sku: string; unit: string; units: UnitRow[]; salePrice: number; attributes: Record<string, string> | null; quantity: number; status: string };

async function postJson<T>(url: string, body: unknown): Promise<{ data?: T; error?: string }> {
  try {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) return { error: data.error || "Không thể lưu, vui lòng thử lại." };
    return { data };
  } catch {
    return { error: "Mất kết nối, vui lòng thử lại." };
  }
}

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
const digits = (value: string) => Number(value.replace(/\D/g, "")) || 0;

/* ------------------------------ Đơn vị tính ------------------------------ */

type DraftUnit = { key: number; name: string; conversion: number; salePrice: number; sku: string };

export function UnitsPanel({ product }: { product: VariantProduct }) {
  const router = useRouter();
  const [baseUnit, setBaseUnit] = useState(product.unit);
  const [units, setUnits] = useState<DraftUnit[]>(() => product.units.map((unit, index) => ({ key: index, name: unit.name, conversion: unit.conversion, salePrice: unit.salePrice, sku: unit.sku || "" })));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const nextKey = useRef(units.length);

  function update(key: number, patch: Partial<DraftUnit>) {
    setUnits((current) => current.map((unit) => (unit.key === key ? { ...unit, ...patch } : unit)));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    const result = await postJson("/api/admin/products/units", {
      productId: product.id,
      unit: baseUnit.trim(),
      units: units.map((unit) => ({ name: unit.name.trim(), conversion: unit.conversion, salePrice: unit.salePrice, sku: unit.sku.trim() || null })),
    });
    setSaving(false);
    if (result.error) return setMessage({ tone: "error", text: result.error });
    setMessage({ tone: "ok", text: "Đã lưu đơn vị tính." });
    router.refresh();
  }

  return (
    <section className="grid gap-3">
      <p className="text-sm text-slate-600">Tồn kho luôn tính theo đơn vị cơ bản. Khi bán theo đơn vị quy đổi (ví dụ Thùng = 24 Lon), kho trừ đúng số đơn vị cơ bản.</p>
      <Field label="Đơn vị cơ bản"><input className={`${inputClass} w-full`} value={baseUnit} maxLength={30} onChange={(event) => setBaseUnit(event.target.value)} /></Field>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="w-[26%] px-2 py-2">Tên đơn vị</th><th className="w-[22%] px-2 py-2">Quy đổi</th><th className="w-[24%] px-2 py-2">Giá bán</th><th className="px-2 py-2">Mã hàng</th><th className="w-10" /></tr></thead>
          <tbody>
            {units.map((unit) => (
              <tr key={unit.key} className="border-t border-slate-100">
                <td className="px-2 py-2"><input aria-label="Tên đơn vị" className={`${inputClass} w-full`} value={unit.name} maxLength={30} onChange={(event) => update(unit.key, { name: event.target.value })} placeholder="Thùng" /></td>
                <td className="px-2 py-2"><div className="flex items-center gap-1"><input aria-label="Giá trị quy đổi" className={`${inputClass} w-full min-w-0`} inputMode="numeric" value={unit.conversion || ""} onChange={(event) => update(unit.key, { conversion: digits(event.target.value) })} /><span className="whitespace-nowrap text-xs text-slate-500">{baseUnit || "đơn vị"}</span></div></td>
                <td className="px-2 py-2"><input aria-label="Giá bán đơn vị" className={`${inputClass} w-full`} inputMode="numeric" value={unit.salePrice || ""} onChange={(event) => update(unit.key, { salePrice: digits(event.target.value) })} placeholder={money(product.salePrice * (unit.conversion || 1))} /></td>
                <td className="px-2 py-2"><input aria-label="Mã hàng đơn vị" className={`${inputClass} w-full`} value={unit.sku} maxLength={60} onChange={(event) => update(unit.key, { sku: event.target.value })} placeholder="Không bắt buộc" /></td>
                <td className="px-2 py-2"><button type="button" aria-label="Xóa đơn vị" onClick={() => setUnits((current) => current.filter((item) => item.key !== unit.key))} className="grid size-8 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></td>
              </tr>
            ))}
            {!units.length ? <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-500">Chưa có đơn vị quy đổi.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" disabled={units.length >= 10} onClick={() => setUnits((current) => [...current, { key: nextKey.current++, name: "", conversion: 2, salePrice: product.salePrice * 2, sku: "" }])}><Plus className="mr-2 size-4" />Thêm đơn vị</Button>
        <div className="flex items-center gap-3">
          {message ? <span role="status" className={`text-sm font-semibold ${message.tone === "ok" ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span> : null}
          <Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu đơn vị tính"}</Button>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- Biến thể -------------------------------- */

type StandardAttribute = { name: string; values: string[] };

/** Xếp giá trị theo thứ tự của thuộc tính chuẩn (S, M, L...), giá trị lạ xếp sau theo ABC. */
function orderValues(values: string[], standard: string[] | undefined) {
  const order = new Map((standard || []).map((value, index) => [value.toLowerCase(), index]));
  return [...new Set(values)].sort((left, right) => (order.get(left.toLowerCase()) ?? 999) - (order.get(right.toLowerCase()) ?? 999) || left.localeCompare(right, "vi"));
}

/** Lưới tồn kho theo 2 thuộc tính đầu (ví dụ Màu × Size); thuộc tính thứ 3 được gộp vào cùng ô. */
export function StockMatrix({ variants, standards }: { variants: VariantProduct[]; standards: StandardAttribute[] }) {
  const keys = [...new Set(variants.flatMap((variant) => Object.keys(variant.attributes || {})))];
  if (!variants.length || !keys.length) return null;
  const standardOf = (key: string) => standards.find((item) => item.name.toLowerCase() === key.toLowerCase())?.values;
  const [rowKey, colKey] = keys;
  const rowValues = orderValues(variants.map((variant) => variant.attributes?.[rowKey] || "-"), standardOf(rowKey));
  const colValues = colKey ? orderValues(variants.map((variant) => variant.attributes?.[colKey] || "-"), standardOf(colKey)) : ["Tồn"];
  const cell = (rowValue: string, colValue: string) => variants.filter((variant) => (variant.attributes?.[rowKey] || "-") === rowValue && (!colKey || (variant.attributes?.[colKey] || "-") === colValue));
  const rowTotal = (rowValue: string) => variants.filter((variant) => (variant.attributes?.[rowKey] || "-") === rowValue).reduce((sum, variant) => sum + variant.quantity, 0);
  const colTotal = (colValue: string) => variants.filter((variant) => !colKey || (variant.attributes?.[colKey] || "-") === colValue).reduce((sum, variant) => sum + variant.quantity, 0);
  return (
    <div className="grid gap-2">
      <strong className="text-slate-700">Tồn kho theo {rowKey}{colKey ? ` × ${colKey}` : ""}</strong>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-center">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2 text-left">{rowKey}{colKey ? ` / ${colKey}` : ""}</th>{colValues.map((value) => <th key={value} className="px-3 py-2">{value}</th>)}{colKey ? <th className="px-3 py-2">Tổng</th> : null}</tr></thead>
          <tbody>
            {rowValues.map((rowValue) => (
              <tr key={rowValue} className="border-t border-slate-100">
                <th className="px-3 py-2 text-left font-semibold">{rowValue}</th>
                {colValues.map((colValue) => {
                  const items = cell(rowValue, colValue);
                  const quantity = items.reduce((sum, variant) => sum + variant.quantity, 0);
                  return <td key={colValue} title={items.map((variant) => variant.sku).join(", ")} className={`px-3 py-2 ${!items.length ? "text-slate-300" : quantity <= 0 ? "bg-red-50 font-semibold text-red-600" : ""}`}>{items.length ? quantity : "·"}</td>;
                })}
                {colKey ? <td className="px-3 py-2 font-semibold">{rowTotal(rowValue)}</td> : null}
              </tr>
            ))}
            {colKey ? <tr className="border-t border-slate-200 bg-slate-50 font-semibold"><th className="px-3 py-2 text-left">Tổng</th>{colValues.map((colValue) => <td key={colValue} className="px-3 py-2">{colTotal(colValue)}</td>)}<td className="px-3 py-2">{variants.reduce((sum, variant) => sum + variant.quantity, 0)}</td></tr> : null}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Ô đỏ là hết hàng, dấu chấm là chưa có biến thể. Rê chuột vào ô để xem mã hàng.</p>
    </div>
  );
}

export function VariantsPanel({ product, variants, parentName, standards = [] }: { product: VariantProduct; variants: VariantProduct[]; parentName: string | null; standards?: StandardAttribute[] }) {
  const router = useRouter();
  const [attributes, setAttributes] = useState(() => {
    const color = standards.find((item) => item.name.toLowerCase() === "màu");
    const size = standards.find((item) => item.name.toLowerCase() === "size");
    return [{ name: color?.name || "Màu", values: "" }, { name: size?.name || "Size", values: "" }];
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  if (parentName) {
    return (
      <section className="grid gap-2 text-sm">
        <p>Đây là biến thể của <strong>{parentName}</strong>.</p>
        {product.attributes ? <div className="flex flex-wrap gap-2">{Object.entries(product.attributes).map(([key, value]) => <StatusBadge key={key} tone="blue">{key}: {value}</StatusBadge>)}</div> : null}
      </section>
    );
  }

  const parsed = attributes.map((attribute) => ({ name: attribute.name.trim(), values: attribute.values.split(",").map((value) => value.trim()).filter(Boolean) })).filter((attribute) => attribute.name && attribute.values.length);
  const count = parsed.length ? parsed.reduce((total, attribute) => total * attribute.values.length, 1) : 0;

  async function generate() {
    if (saving || !count) return;
    setSaving(true);
    setMessage(null);
    const result = await postJson<{ created: number; skipped: number }>("/api/admin/products/variants", { productId: product.id, attributes: parsed });
    setSaving(false);
    if (result.error || !result.data) return setMessage({ tone: "error", text: result.error || "Không thể tạo biến thể." });
    setMessage({ tone: "ok", text: `Đã tạo ${result.data.created} biến thể${result.data.skipped ? `, bỏ qua ${result.data.skipped} đã có` : ""}.` });
    router.refresh();
  }

  return (
    <section className="grid gap-4 text-sm">
      <p className="text-slate-600">Mỗi biến thể là một hàng hóa riêng (mã, giá, tồn kho riêng), sao chép giá, nhóm hàng và thương hiệu từ hàng gốc. Nhập giá trị cách nhau bằng dấu phẩy, hoặc bấm giá trị chuẩn bên dưới.</p>
      <StockMatrix variants={variants} standards={standards} />
      <div className="grid gap-2">
        {attributes.map((attribute, index) => (
          <div key={index} className="grid gap-2 md:grid-cols-[10rem_minmax(0,1fr)_2.5rem]">
            <input aria-label="Tên thuộc tính" className={inputClass} value={attribute.name} maxLength={30} onChange={(event) => setAttributes((current) => current.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)))} placeholder="Thuộc tính" />
            <input aria-label={`Giá trị ${attribute.name || "thuộc tính"}`} className={inputClass} value={attribute.values} onChange={(event) => setAttributes((current) => current.map((item, i) => (i === index ? { ...item, values: event.target.value } : item)))} placeholder="Đỏ, Xanh, Đen" />
            <button type="button" aria-label="Xóa thuộc tính" onClick={() => setAttributes((current) => current.filter((_, i) => i !== index))} className="grid size-10 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>
            {(() => {
              const standard = standards.find((item) => item.name.toLowerCase() === attribute.name.trim().toLowerCase());
              if (!standard) return null;
              const chosen = attribute.values.split(",").map((value) => value.trim()).filter(Boolean);
              const toggle = (value: string) => {
                const next = chosen.some((item) => item.toLowerCase() === value.toLowerCase()) ? chosen.filter((item) => item.toLowerCase() !== value.toLowerCase()) : orderValues([...chosen, value], standard.values);
                setAttributes((current) => current.map((item, i) => (i === index ? { ...item, values: next.join(", ") } : item)));
              };
              return (
                <div className="flex flex-wrap gap-1.5 md:col-start-2">
                  {standard.values.map((value) => {
                    const active = chosen.some((item) => item.toLowerCase() === value.toLowerCase());
                    return <button key={value} type="button" aria-pressed={active} onClick={() => toggle(value)} className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`}>{value}</button>;
                  })}
                </div>
              );
            })()}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" disabled={attributes.length >= 3} onClick={() => setAttributes((current) => [...current, { name: "", values: "" }])}><Plus className="mr-2 size-4" />Thêm thuộc tính</Button>
        <div className="flex items-center gap-3">
          {message ? <span role="status" className={`font-semibold ${message.tone === "ok" ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span> : null}
          <Button onClick={() => void generate()} disabled={saving || !count || count > 50}>{saving ? "Đang tạo..." : `Tạo ${count || ""} biến thể`}</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[520px] text-left">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Biến thể</th><th className="px-3 py-2">Mã hàng</th><th className="px-3 py-2 text-right">Giá bán</th><th className="px-3 py-2 text-right">Tồn</th></tr></thead>
          <tbody>
            {variants.map((variant) => (
              <tr key={variant.id} className="border-t border-slate-100">
                <td className="px-3 py-2">{variant.attributes ? Object.values(variant.attributes).join(" / ") : variant.name}</td>
                <td className="px-3 py-2 font-mono text-xs">{variant.sku}</td>
                <td className="px-3 py-2 text-right">{money(variant.salePrice)}</td>
                <td className="px-3 py-2 text-right">{variant.quantity}</td>
              </tr>
            ))}
            {!variants.length ? <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-500">Chưa có biến thể.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------ Import Excel ------------------------------ */

type ImportRow = { row: number; sku: string; name: string; action: "create" | "update" | "error"; costPrice: number | null; salePrice: number | null; stock: number | null; category: string | null; message: string | null };
type ImportResult = { total: number; creates: number; updates: number; errors: number; categoriesToCreate: string[]; rows: ImportRow[]; committed: boolean };

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function ImportProductsModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pick(next: File | undefined) {
    setResult(null);
    setError("");
    setFile(null);
    if (!next) return;
    if (next.size > 5 * 1024 * 1024) return setError("File vượt quá 5MB.");
    if (!/\.(xlsx|csv)$/i.test(next.name)) return setError("Chỉ nhận file .xlsx hoặc .csv.");
    const picked = { name: next.name, data: toBase64(await next.arrayBuffer()) };
    setFile(picked);
    await run("preview", picked);
  }

  async function run(action: "preview" | "commit", target = file) {
    if (!target || busy) return;
    setBusy(true);
    setError("");
    const response = await postJson<ImportResult>("/api/admin/products/import", { action, fileName: target.name, data: target.data });
    setBusy(false);
    if (response.error || !response.data) return setError(response.error || "Không thể đọc file.");
    setResult(response.data);
    if (response.data.committed) router.refresh();
  }

  const actionLabel = { create: "Thêm mới", update: "Cập nhật", error: "Lỗi" } as const;
  const actionTone = { create: "blue", update: "emerald", error: "red" } as const;

  return (
    <ModalShell
      title="Import hàng hóa từ file"
      onClose={onClose}
      width="max-w-5xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>{result?.committed ? "Đóng" : "Huỷ"}</Button>
          {!result?.committed ? <Button onClick={() => void run("commit")} disabled={!result || busy || result.errors > 0 || !result.total}>{busy ? "Đang xử lý..." : `Import ${result?.total || ""} dòng`}</Button> : null}
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        <p className="text-slate-600">Thêm mới hoặc cập nhật hàng hóa theo Mã hàng. Tồn kho thay đổi được ghi vào lịch sử kho với ghi chú &quot;Import Excel&quot;.</p>
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-blue-200 bg-blue-50/50 p-4">
          <FileSpreadsheet className="size-8 text-blue-600" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{file ? file.name : "Chọn file Excel (.xlsx) hoặc CSV, tối đa 5MB và 2.000 dòng"}</p>
            <p className="text-xs text-slate-500">Cột: Mã hàng, Tên hàng, Nhóm hàng, Giá vốn, Giá bán, Tồn kho, Đơn vị tính, Tồn tối thiểu, Trạng thái. Nhóm hàng chưa có sẽ được tạo mới.</p>
          </div>
          <a href="/api/admin/products/import" className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50"><Download className="size-4" />File mẫu</a>
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700">
            <Upload className="size-4" />Chọn file
            <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
          </label>
        </div>
        {busy && !result ? <p className="text-slate-500">Đang đọc file...</p> : null}
        {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 font-medium text-red-700">{error}</p> : null}
        {result ? (
          <>
            <div className={`rounded-md px-3 py-2 font-semibold ${result.committed ? "bg-emerald-50 text-emerald-800" : result.errors ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-800"}`}>
              {result.committed ? "Đã import xong: " : "Kiểm tra file: "}
              {result.creates} thêm mới · {result.updates} cập nhật · {result.errors} lỗi
              {result.categoriesToCreate.length ? ` · nhóm hàng mới: ${result.categoriesToCreate.join(", ")}` : ""}
              {result.errors && !result.committed ? ". Sửa các dòng lỗi trong file rồi chọn lại." : ""}
            </div>
            <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[720px] text-left">
                <thead className="sticky top-0 bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Dòng</th><th className="px-3 py-2">Mã hàng</th><th className="px-3 py-2">Tên hàng</th><th className="px-3 py-2">Nhóm</th><th className="px-3 py-2 text-right">Giá bán</th><th className="px-3 py-2 text-right">Tồn</th><th className="px-3 py-2">Kết quả</th></tr></thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={row.row} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-2 text-slate-500">{row.row}</td>
                      <td className="px-3 py-2 font-mono text-xs">{row.sku || <span className="text-slate-400">Tự tạo</span>}</td>
                      <td className="px-3 py-2">{row.name}</td>
                      <td className="px-3 py-2">{row.category || "-"}</td>
                      <td className="px-3 py-2 text-right">{row.salePrice == null ? "-" : money(row.salePrice)}</td>
                      <td className="px-3 py-2 text-right">{row.stock ?? "-"}</td>
                      <td className="px-3 py-2"><StatusBadge tone={actionTone[row.action]}>{actionLabel[row.action]}</StatusBadge>{row.message ? <p className="mt-1 text-xs text-red-700">{row.message}</p> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </ModalShell>
  );
}

/* ------------------------------- Định lượng ------------------------------- */

export type ProductType = "GOODS" | "PROCESSED" | "MANUFACTURED" | "SERVICE";
type Material = { id: string; name: string; sku: string; unit: string; costPrice: number; available: number };
type RecipeProduct = { id: string; name: string; unit: string; productType: ProductType; components: Array<{ componentId: string; quantity: number }>; quantity: number; reservedQuantity: number };

const TYPE_OPTIONS: Array<{ id: ProductType; label: string; hint: string }> = [
  { id: "GOODS", label: "Hàng hóa", hint: "Có tồn kho, nhập và bán theo số lượng (chai nước, bánh đóng gói, nguyên liệu)." },
  { id: "PROCESSED", label: "Món chế biến", hint: "Không có tồn riêng. Bán 1 món thì trừ kho nguyên liệu theo định lượng (cà phê sữa, trà đào)." },
  { id: "MANUFACTURED", label: "Hàng sản xuất", hint: "Có tồn kho, làm ra bằng phiếu sản xuất từ nguyên liệu (cốt cà phê, syrup tự nấu)." },
  { id: "SERVICE", label: "Dịch vụ", hint: "Không quản lý tồn kho (phí phục vụ, phụ thu)." },
];

export function RecipePanel({ product, materials }: { product: RecipeProduct; materials: Material[] }) {
  const router = useRouter();
  const [productType, setProductType] = useState<ProductType>(product.productType);
  const [lines, setLines] = useState(() => product.components.map((row, index) => ({ key: index, componentId: row.componentId, quantity: row.quantity })));
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const nextKey = useRef(lines.length);
  const byId = new Map(materials.map((item) => [item.id, item]));
  const hasRecipe = productType === "PROCESSED" || productType === "MANUFACTURED";
  const term = search.trim().toLowerCase();
  const matches = term ? materials.filter((item) => !lines.some((line) => line.componentId === item.id) && (item.name.toLowerCase().includes(term) || item.sku.toLowerCase().includes(term))).slice(0, 8) : [];
  const cost = lines.reduce((sum, line) => sum + (byId.get(line.componentId)?.costPrice || 0) * line.quantity, 0);
  const canMake = lines.length ? Math.max(0, Math.min(...lines.map((line) => Math.floor((byId.get(line.componentId)?.available || 0) / Math.max(1, line.quantity))))) : 0;

  async function save() {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    const result = await postJson("/api/admin/products/recipe", { productId: product.id, productType, components: hasRecipe ? lines.map((line) => ({ componentId: line.componentId, quantity: line.quantity })) : [] });
    setSaving(false);
    if (result.error) return setMessage({ tone: "error", text: result.error });
    setMessage({ tone: "ok", text: "Đã lưu định lượng." });
    router.refresh();
  }

  return (
    <section className="grid gap-4 text-sm">
      <div className="grid gap-2 md:grid-cols-2">
        {TYPE_OPTIONS.map((option) => (
          <label key={option.id} className={`flex cursor-pointer gap-2 rounded-lg border p-3 ${productType === option.id ? "border-blue-500 bg-blue-50/50" : "border-slate-200 hover:bg-slate-50"}`}>
            <input type="radio" name="productType" className="mt-1" checked={productType === option.id} onChange={() => setProductType(option.id)} />
            <span><strong>{option.label}</strong><span className="block text-xs text-slate-500">{option.hint}</span></span>
          </label>
        ))}
      </div>
      {hasRecipe ? (
        <>
          <p className="text-slate-600">Nguyên liệu cho <strong>1 {product.unit}</strong> {product.name}. Số lượng tính theo đơn vị cơ bản của nguyên liệu (ví dụ cà phê theo gram, sữa theo ml).</p>
          <label className="relative block">
            <input className={`${inputClass} w-full`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm nguyên liệu theo tên hoặc mã để thêm" aria-label="Tìm nguyên liệu" />
            {matches.length ? (
              <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                {matches.map((item) => (
                  <button key={item.id} type="button" className="flex w-full justify-between px-3 py-2 text-left hover:bg-slate-50" onClick={() => { setLines((current) => [...current, { key: nextKey.current++, componentId: item.id, quantity: 1 }]); setSearch(""); }}>
                    <span>{item.name} <span className="text-xs text-slate-500">{item.sku}</span></span><span className="text-xs text-slate-500">Tồn {item.available} {item.unit}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </label>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Nguyên liệu</th><th className="w-40 px-3 py-2">Số lượng</th><th className="px-3 py-2 text-right">Giá vốn</th><th className="w-10" /></tr></thead>
              <tbody>
                {lines.map((line) => {
                  const item = byId.get(line.componentId);
                  return (
                    <tr key={line.key} className="border-t border-slate-100">
                      <td className="px-3 py-2">{item?.name || "Nguyên liệu không còn kinh doanh"}<p className="text-xs text-slate-500">Tồn {item?.available ?? 0} {item?.unit}</p></td>
                      <td className="px-3 py-2"><div className="flex items-center gap-1"><input aria-label="Số lượng nguyên liệu" className={`${inputClass} w-full min-w-0`} inputMode="numeric" value={line.quantity || ""} onChange={(event) => setLines((current) => current.map((row) => row.key === line.key ? { ...row, quantity: digits(event.target.value) } : row))} /><span className="text-xs text-slate-500">{item?.unit}</span></div></td>
                      <td className="px-3 py-2 text-right">{money((item?.costPrice || 0) * line.quantity)}</td>
                      <td className="px-3 py-2"><button type="button" aria-label="Xóa nguyên liệu" onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))} className="grid size-8 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></td>
                    </tr>
                  );
                })}
                {!lines.length ? <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-500">Chưa có nguyên liệu. Tìm và thêm ở ô phía trên.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <p className="text-slate-600">Giá vốn theo định lượng: <strong>{money(cost)}</strong> · Nguyên liệu hiện đủ cho <strong>{canMake}</strong> {product.unit}.</p>
        </>
      ) : null}
      {product.productType !== productType && (product.quantity !== 0 || product.reservedQuantity !== 0) && (productType === "PROCESSED" || productType === "SERVICE") ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">Hàng đang còn tồn {product.quantity}. Kiểm kho về 0 trước khi đổi loại.</p>
      ) : null}
      <div className="flex items-center justify-end gap-3">
        {message ? <span role="status" className={`font-semibold ${message.tone === "ok" ? "text-emerald-700" : "text-red-700"}`}>{message.text}</span> : null}
        <Button onClick={() => void save()} disabled={saving}>{saving ? "Đang lưu..." : "Lưu định lượng"}</Button>
      </div>
    </section>
  );
}
