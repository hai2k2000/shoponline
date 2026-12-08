import { EmptyPanel, Field, inputClass, money, PageIntro, StatusPill, StoreButton, StoreShell } from "@/components/public/ui";
import { requireActivePageSession } from "@/lib/page-session";
import { prisma } from "@/lib/prisma";
import { VietQrBox } from "@/components/VietQrBox";
import { findTrackingOrder } from "@/server/services/tracking-service";

export const dynamic = "force-dynamic";

export default async function TrackingPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  await requireActivePageSession("/tracking");
  const { code = "" } = await searchParams;
  const [setting, order] = await Promise.all([
    prisma.storeSetting.findUnique({ where: { id: "default" } }),
    findTrackingOrder(prisma, code),
  ]);

  return (
    <StoreShell storeName={setting?.storeName || "ShopOnline"} compact>
      <PageIntro
        eyebrow="Cửa hàng"
        title="Tra cứu đơn hàng"
        description="Nhập mã đơn để xem trạng thái xử lý, thanh toán, vận đơn và danh sách sản phẩm đã đặt."
      />

      <form className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_auto]">
        <Field label="Mã đơn">
          <input className={inputClass} name="code" defaultValue={code} placeholder="Nhập mã đơn" />
        </Field>
        <div className="flex items-end">
          <StoreButton type="submit">Tra cứu</StoreButton>
        </div>
      </form>

      {code && !order ? (
        <EmptyPanel
          title="Không tìm thấy đơn hàng"
          description="Kiểm tra lại mã đơn hoặc liên hệ cửa hàng nếu bạn cần hỗ trợ."
          action={<StoreButton href="/products" variant="outline">Tiếp tục mua hàng</StoreButton>}
        />
      ) : null}

      {order ? (
        <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{order.orderCode}</h2>
              <p className="text-sm text-slate-500">{order.customerName} - {dateText(order.createdAt)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusPill>{viOrderStatus(order.orderStatus)}</StatusPill>
              <StatusPill>{viPaymentStatus(order.paymentStatus)}</StatusPill>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryBox label="Đã thanh toán" value={money(order.paid)} tone="emerald" />
            <SummaryBox label="Còn phải thu" value={money(order.remaining)} tone="amber" />
            <SummaryBox label="Vận đơn" value={order.latestShipment ? viShipmentStatus(order.latestShipment.status) : "Chưa có"} tone="slate" />
          </div>

          {!["CANCELLED", "RETURNED"].includes(order.orderStatus) ? <VietQrBox bank={setting} amount={order.remaining} orderCode={order.orderCode} /> : null}

          {order.latestShipment ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="font-semibold">Thông tin giao hàng</div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Info label="Đơn vị giao" value={order.latestShipment.carrier} />
                <Info label="Dịch vụ" value={order.latestShipment.service || "-"} />
                <Info label="Mã vận đơn" value={order.latestShipment.trackingCode || "-"} />
                <Info label="Ngày gửi" value={order.latestShipment.shippedAt ? dateText(order.latestShipment.shippedAt) : "-"} />
                <Info label="Ngày giao" value={order.latestShipment.deliveredAt ? dateText(order.latestShipment.deliveredAt) : "-"} />
              </div>
            </div>
          ) : null}

          <div className="grid gap-2">
            {order.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm">
                <span>{item.productName} x{item.quantity}</span>
                <strong>{money(item.total)}</strong>
              </div>
            ))}
          </div>

          <div className="grid gap-2 border-t border-slate-100 pt-4 text-sm">
            <Line label="Tạm tính" value={money(order.subtotal)} />
            <Line label="Phí giao hàng" value={money(order.shippingFee)} />
            {order.discount > 0 ? <Line label="Giảm giá" value={`-${money(order.discount)}`} className="text-emerald-700" /> : null}
            <Line label="Đã thanh toán" value={money(order.paid)} />
            <Line label="Còn phải thu" value={money(order.remaining)} />
            <Line label="Tổng tiền" value={money(order.total)} className="text-base" />
          </div>
        </section>
      ) : null}

      <StoreButton href="/products" variant="outline">Tiếp tục mua hàng</StoreButton>
    </StoreShell>
  );
}

function SummaryBox({ label, value, tone }: { label: string; value: string; tone: "emerald" | "amber" | "slate" }) {
  const toneClass = tone === "emerald" ? "bg-emerald-50 text-emerald-700" : tone === "amber" ? "bg-amber-50 text-amber-700" : "bg-slate-50 text-slate-900";
  return (
    <div className={`rounded-lg p-3 text-sm ${toneClass}`}>
      <span className="text-slate-600">{label}</span>
      <strong className="mt-1 block text-lg">{value}</strong>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-xs text-slate-500">{label}</span>
      <strong className="block">{value}</strong>
    </div>
  );
}

function Line({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className={`flex justify-between ${className}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function viOrderStatus(status: string) {
  return ({ NEW: "Mới", CONFIRMED: "Đã xác nhận", PACKING: "Đang đóng gói", SHIPPING: "Đang giao", COMPLETED: "Hoàn tất", CANCELLED: "Đã hủy", RETURNED: "Đã trả hàng" } as Record<string, string>)[status] || status;
}

function viPaymentStatus(status: string) {
  return ({ UNPAID: "Chưa thanh toán", PARTIAL: "Thanh toán một phần", PAID: "Đã thanh toán", REFUNDED: "Đã hoàn tiền" } as Record<string, string>)[status] || status;
}

function viShipmentStatus(status: string) {
  return ({ PENDING: "Chờ xử lý", PACKED: "Đã đóng gói", SHIPPED: "Đang giao", DELIVERED: "Đã giao", FAILED: "Giao lỗi", RETURNED: "Hoàn về" } as Record<string, string>)[status] || status;
}

function dateText(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
