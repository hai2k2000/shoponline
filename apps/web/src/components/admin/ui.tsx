import type { ReactNode } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Search } from "lucide-react";

export type Tone = "slate" | "emerald" | "amber" | "red" | "blue";

const toneStyles: Record<Tone, string> = {
  slate: "border-slate-200 bg-white text-slate-950",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  red: "border-red-200 bg-red-50 text-red-800",
  blue: "border-sky-200 bg-sky-50 text-sky-800",
};

// StatCard: thẻ trắng, màu tone chỉ ở vạch nhấn và con số.
const statAccent: Record<Tone, string> = {
  slate: "before:bg-slate-300 [&_strong]:text-slate-950",
  emerald: "before:bg-emerald-500 [&_strong]:text-emerald-700",
  amber: "before:bg-amber-500 [&_strong]:text-amber-700",
  red: "before:bg-red-500 [&_strong]:text-red-700",
  blue: "before:bg-sky-500 [&_strong]:text-sky-700",
};

const dotStyles: Record<Tone, string> = { slate: "bg-slate-400", emerald: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500", blue: "bg-sky-500" };

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2";

const badgeStyles: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
};

export const tealGradientClass = "bg-gradient-to-r from-teal-700 via-cyan-600 to-teal-400 text-white shadow-sm shadow-teal-900/15 hover:from-teal-800 hover:via-cyan-700 hover:to-teal-500";

export function AdminPage({ children }: { children: ReactNode }) {
  return <main className="min-h-screen bg-slate-50 px-4 py-5 text-slate-950 sm:px-6 lg:px-8 lg:py-6"><div className="mx-auto grid max-w-7xl grid-cols-1 gap-5">{children}</div></main>;
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex min-w-0 flex-col gap-3 pb-1 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium text-teal-700">{eyebrow}</p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-950 sm:text-[1.75rem] sm:leading-9">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">{description}</p> : null}
      </div>
      {action ? <div className="admin-page-actions flex max-w-full shrink-0 flex-nowrap gap-2 overflow-x-auto pb-1">{action}</div> : null}
    </header>
  );
}

export function Button({ children, tone = "slate", variant = "solid", type = "button", disabled, onClick }: { children: ReactNode; tone?: Tone; variant?: "solid" | "outline"; type?: "button" | "submit"; disabled?: boolean; onClick?: () => void }) {
  const solid = tone === "slate" ? tealGradientClass : `${toneStyles[tone]} border hover:brightness-95`;
  const outline = "border border-slate-200 bg-white text-slate-700 shadow-sm shadow-slate-900/5 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950";
  return <button type={type} disabled={disabled} onClick={onClick} className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${variant === "solid" ? solid : outline}`}>{children}</button>;
}

export function StatCard({ label, value, hint, tone = "slate" }: { label: string; value: ReactNode; hint?: string; tone?: Tone }) {
  return <article className={`relative overflow-hidden rounded-xl border border-slate-200 bg-white p-4 pl-5 text-slate-950 shadow-sm shadow-slate-900/5 before:absolute before:inset-y-0 before:left-0 before:w-1 ${statAccent[tone]}`}><span className="text-xs font-medium text-slate-500">{label}</span><strong className="mt-1 block text-2xl font-bold tracking-tight tabular-nums">{value}</strong>{hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}</article>;
}

export function FilterBar({ children, resultText }: { children: ReactNode; resultText?: string }) {
  return <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm shadow-slate-900/5"><div className="flex min-w-0 items-end gap-3 overflow-x-auto pb-1"><div className="flex min-w-0 flex-nowrap items-end gap-3">{children}</div>{resultText ? <div className="ml-auto flex h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-slate-100 px-3.5 text-xs font-semibold text-slate-600 tabular-nums">{resultText}</div> : null}</div></section>;
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="grid min-w-64 shrink-0 gap-1.5 text-xs font-medium text-slate-600"><span>Tìm kiếm</span><span className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><input className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-sm font-normal text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:bg-white focus:ring-4 focus:ring-teal-500/10" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></span></label>;
}

export function SelectField({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return <label className="grid min-w-44 shrink-0 gap-1.5 text-xs font-medium text-slate-600"><span>{label}</span><select className="h-10 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-950 outline-none transition hover:border-slate-300 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10" value={value} onChange={(event) => onChange(event.target.value)}>{children}</select></label>;
}

export function DataPanel({ children }: { children: ReactNode }) {
  return <section className="admin-data-panel overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-900/5"><div className="overflow-x-auto">{children}</div></section>;
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="grid place-items-center gap-2 px-4 py-14 text-center"><span className="mb-1 grid size-12 place-items-center rounded-full bg-slate-100 ring-8 ring-slate-50"><AlertCircle className="size-6 text-slate-400" aria-hidden="true" /></span><strong className="text-sm font-semibold text-slate-800">{title}</strong><p className="max-w-md text-sm leading-6 text-slate-500">{description}</p></div>;
}

export function StatusBadge({ children, tone = "slate" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold leading-5 ring-1 ring-inset ${badgeStyles[tone]}`}><span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${dotStyles[tone]}`} />{children}</span>;
}

export function ModalShell({ title, subtitle, children, footer, onClose, width = "max-w-3xl" }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void; width?: string }) {
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4 backdrop-blur-[2px]"><section role="dialog" aria-modal="true" aria-label={title} className={`grid max-h-[calc(100dvh-2rem)] w-full ${width} grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-2xl bg-white shadow-2xl shadow-slate-950/20 ring-1 ring-slate-900/5`}><div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4"><div className="min-w-0"><h2 className="text-lg font-bold tracking-tight text-slate-950">{title}</h2>{subtitle ? <p className="mt-0.5 truncate font-mono text-xs text-slate-500">{subtitle}</p> : null}</div><Button variant="outline" onClick={onClose}>Đóng</Button></div><div className="overflow-y-auto px-6 py-5">{children}</div>{footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">{footer}</div> : null}</section></div>;
}

export function Pagination({ page, pageCount, onPageChange }: { page: number; pageCount: number; onPageChange: (page: number) => void }) {
  if (pageCount <= 1) return null;
  return <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm"><span className="font-medium text-slate-500 tabular-nums">Trang <strong className="font-semibold text-slate-900">{page}</strong> / {pageCount}</span><div className="flex gap-2"><button className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`} disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Trang trước"><ChevronLeft className="size-4" /></button><button className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)} aria-label="Trang sau"><ChevronRight className="size-4" /></button></div></div>;
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`grid min-w-0 gap-1.5 text-sm font-medium text-slate-700 ${wide ? "md:col-span-2" : ""}`}>{label}{children}</label>;
}

export const inputClass = "h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 disabled:bg-slate-50 disabled:text-slate-500";
export const textareaClass = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-950 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10";
