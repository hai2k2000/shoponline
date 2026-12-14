import type { ReactNode } from "react";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { currentBranch } from "@/lib/current-branch";
import { vnDateText, vnDateFromIso, vnTodayIso } from "@/lib/store-settings";
import { AdminPage, PageHeader, StatCard } from "@/components/admin/ui";
import { CHANNEL_LABELS, getEndOfDayReport, METHOD_LABELS } from "@/server/services/end-of-day-service";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export default async function EndOfDayPage({ searchParams }: { searchParams: Promise<{ date?: string; branch?: string }> }) {
  const user = await requireAdminPageUser("reports:read", "/admin/reports/end-of-day");
  const params = await searchParams;
  const today = vnTodayIso();
  const date = isoDate.test(params.date || "") && params.date! <= today ? params.date! : today;
  const { branches } = await currentBranch(user);
  const branch = branches.find((item) => item.id === params.branch) || null;
  const [report, store] = await Promise.all([
    getEndOfDayReport(prisma, date, branch?.id ?? null),
    prisma.storeSetting.findUnique({ where: { id: "default" }, select: { storeName: true } }),
  ]);
  const { sales, cash, products, stock } = report;
  const grossProfit = products.revenue - products.cost;
  const printedAt = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

  return (
    <AdminPage>
      <style>{`@media print { body * { visibility: hidden; } #eod-report, #eod-report * { visibility: visible; } #eod-report { position: absolute; left: 0; top: 0; width: 100%; } .eod-no-print { display: none !important; } }`}</style>
      <PageHeader
        eyebrow="Admin / Báo cáo / Cuối ngày"
        title="Báo cáo cuối ngày"
        description="Tổng hợp bán hàng, thu chi, hàng hóa và kho trong một ngày để đối soát khi đóng ca."
        action={
          <form method="get" className="eod-no-print flex items-end gap-2">
            <label className="grid gap-1 text-xs font-semibold text-slate-700">
              <span>Ngày</span>
              <input type="date" name="date" defaultValue={date} max={today} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" />
            </label>
            {branches.length > 1 ? (
              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                <span>Chi nhánh</span>
                <select name="branch" defaultValue={branch?.id || ""} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"><option value="">Tất cả chi nhánh</option>{branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              </label>
            ) : null}
            <button type="submit" className="inline-flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">Xem</button>
            <PrintButton />
          </form>
        }
      />

      {branch ? <p className="eod-no-print rounded-lg border border-blue-100 bg-blue-50 px-4 py-2 text-sm text-blue-900">Đang xem bán hàng của chi nhánh <strong>{branch.name}</strong>. Thu chi và kho tính cho toàn cửa hàng.</p> : null}
      <div id="eod-report" className="grid gap-4">
        <div className="hidden text-center print:block">
          <p className="text-base font-bold uppercase">{store?.storeName || "ShopOnline"}</p>
          <p className="font-semibold">BÁO CÁO CUỐI NGÀY {vnDateText(vnDateFromIso(date))}</p>
          {branch ? <p className="text-sm">Chi nhánh: {branch.name}</p> : null}
          <p className="text-xs">In lúc {printedAt} bởi {user.name}</p>
        </div>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Doanh thu" value={money(sales.revenue)} tone="emerald" hint={`${sales.orders} đơn hàng`} />
          <StatCard label="Tiền đã thu" value={money(sales.collected)} tone="blue" hint="Thu tiền đơn trong ngày" />
          <StatCard label="Lợi nhuận gộp" value={money(grossProfit)} tone={grossProfit >= 0 ? "slate" : "red"} hint="Doanh thu hàng hóa trừ giá vốn" />
          <StatCard label="Tồn quỹ cuối ngày" value={money(cash.cash.closing + cash.bank.closing)} hint={`Tiền mặt ${money(cash.cash.closing)}`} />
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="Bán hàng">
            <Rows
              rows={[
                ["Số đơn hàng", sales.orders],
                ["Tổng tiền hàng", money(sales.subtotal)],
                ["Giảm giá", money(-sales.discount)],
                ["Phí giao hàng", money(sales.shippingFee)],
                ["Thu khác", money(sales.otherFees)],
                ["Doanh thu", money(sales.revenue), true],
                ["Khách còn nợ", money(sales.unpaid)],
                ["Đơn đã hủy", `${sales.cancelledOrders} đơn · ${money(sales.cancelledValue)}`],
                ["Hoàn tiền trả hàng", money(-sales.refunded)],
              ]}
            />
            <SubTable title="Theo kênh bán" head={["Kênh", "Số đơn", "Doanh thu"]} rows={sales.byChannel.map((row) => [CHANNEL_LABELS[row.channel] || row.channel, row.orders, money(row.total)])} />
            <SubTable title="Tiền thu theo phương thức" head={["Phương thức", "", "Số tiền"]} rows={sales.byMethod.map((row) => [METHOD_LABELS[row.method] || row.method, "", money(row.amount)])} />
          </Card>

          <Card title="Thu chi">
            <SubTable
              title="Theo quỹ"
              head={["", "Tiền mặt", "Ngân hàng"]}
              rows={[
                ["Đầu ngày", money(cash.cash.opening), money(cash.bank.opening)],
                ["Thu", money(cash.cash.receipts), money(cash.bank.receipts)],
                ["Chi", money(-cash.cash.payments), money(-cash.bank.payments)],
                ["Cuối ngày", money(cash.cash.closing), money(cash.bank.closing)],
              ]}
            />
            <SubTable title="Theo loại thu chi" head={["Loại", "Số phiếu", "Số tiền"]} rows={cash.byCategory.map((row) => [row.category, row.count, row.type === "RECEIPT" ? money(row.amount) : money(-row.amount)])} />
            <a className="eod-no-print text-sm font-semibold text-emerald-700 hover:underline" href={`/admin/finance/cash-book?range=custom&from=${date}&to=${date}`}>Mở Sổ quỹ ngày này</a>
          </Card>
        </div>

        <Card title={`Hàng hóa đã bán (${products.rows.length} mặt hàng)`}>
          <SubTable
            head={["Hàng hóa", "SL", "Doanh thu", "Giá vốn", "Lợi nhuận"]}
            rows={[
              ...products.rows.map((row) => [<span key="n">{row.name}<span className="ml-2 font-mono text-xs text-slate-500">{row.sku}</span></span>, row.quantity, money(row.revenue), money(row.cost), money(row.revenue - row.cost)]),
              ...(products.rows.length ? [[<strong key="t">Tổng</strong>, products.quantity, money(products.revenue), money(products.cost), money(grossProfit)]] : []),
            ]}
          />
        </Card>

        <Card title="Kho">
          <SubTable
            head={["Chứng từ", "Số phiếu", "Số lượng", "Giá trị"]}
            rows={[
              ["Kiểm kho (lệch)", stock.stocktake.count, signed(stock.stocktake.quantity), money(stock.stocktake.value)],
              ["Xuất hủy", stock.writeOff.count, stock.writeOff.quantity, money(stock.writeOff.value)],
              ["Xuất dùng nội bộ", stock.internalUse.count, stock.internalUse.quantity, money(stock.internalUse.value)],
              ["Trả hàng nhập", stock.supplierReturn.count, stock.supplierReturn.quantity, money(stock.supplierReturn.value)],
            ]}
          />
        </Card>
      </div>
    </AdminPage>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid content-start gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm print:border-0 print:shadow-none"><h2 className="text-base font-semibold text-slate-950">{title}</h2>{children}</section>;
}

function Rows({ rows }: { rows: Array<[string, ReactNode, boolean?]> }) {
  return (
    <dl className="grid gap-1 text-sm">
      {rows.map(([label, value, strong]) => (
        <div key={label} className="flex justify-between gap-3 border-b border-dashed border-slate-100 py-1">
          <dt className="text-slate-600">{label}</dt>
          <dd className={strong ? "font-bold text-slate-950" : "font-semibold"}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SubTable({ title, head, rows }: { title?: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="grid grid-cols-1 gap-1">
      {title ? <h3 className="text-xs font-semibold uppercase text-slate-500">{title}</h3> : null}
      <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-slate-500">
          <tr>{head.map((cell, index) => <th key={index} className={`py-1 font-semibold ${index ? "text-right" : "text-left"}`}>{cell}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-t border-slate-100">
              {row.map((cell, index) => <td key={index} className={`py-1.5 ${index ? "text-right" : ""}`}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {!rows.length ? <p className="py-2 text-sm text-slate-500">Không có dữ liệu.</p> : null}
    </div>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
}

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value);
}
