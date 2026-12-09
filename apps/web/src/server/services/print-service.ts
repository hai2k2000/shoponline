import type { PrintTemplateType, PrismaClient } from "@/generated/prisma/client";
import { AdminFormError } from "@/lib/admin-form";
import type { AdminPagePermission } from "@/lib/admin-permissions";
import { DEFAULT_TEMPLATES, imageTag, sanitizeTemplate, vndInWords, type PrintData, type PrintType, type PrintValues } from "@/lib/print-templates";
import { vietQrImageUrl } from "@/lib/store-settings";
import { resolveSurcharges } from "@/server/services/surcharge-service";
import { CHANNEL_LABELS, METHOD_LABELS } from "@/server/services/end-of-day-service";

const money = (value: unknown) => new Intl.NumberFormat("vi-VN").format(Math.round(Number(value) || 0));
const dateTime = (value: Date | null | undefined) =>
  value ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(value) : "";

const STOCK_DOC_TITLES: Record<string, string> = { STOCKTAKE: "PHIẾU KIỂM KHO", WRITE_OFF: "PHIẾU XUẤT HỦY", SUPPLIER_RETURN: "PHIẾU TRẢ HÀNG NHẬP", INTERNAL_USE: "PHIẾU XUẤT DÙNG NỘI BỘ" };
const STOCK_DOC_STATUS: Record<string, string> = { DRAFT: "Phiếu tạm", COMPLETED: "Hoàn thành", CANCELLED: "Đã hủy" };
const PURCHASE_STATUS: Record<string, string> = { DRAFT: "Nháp", ORDERED: "Đã đặt", RECEIVED: "Đã nhận", CANCELLED: "Đã hủy" };

function surchargeText(value: unknown) {
  const lines = Array.isArray(value) ? (value as Array<{ name?: unknown; amount?: unknown }>) : [];
  return lines.map((line) => `${String(line.name || "")}: ${money(line.amount)}`).join(" · ");
}

/** Page permission needed to print each document type (same as reading it). */
export function printPermission(type: PrintType, stockDocType?: string): AdminPagePermission {
  if (type === "ORDER") return "orders:read";
  if (type === "PURCHASE") return "purchases:read";
  if (type === "CASH_VOUCHER") return "finance:read";
  if (type === "TAB_BILL") return "orders:read";
  return stockDocType === "SUPPLIER_RETURN" ? "purchases:read" : "inventory:read";
}

async function storeFields(db: PrismaClient, printedBy: string): Promise<PrintValues> {
  const setting = await db.storeSetting.findUnique({ where: { id: "default" } });
  return {
    Ten_Cua_Hang: setting?.storeName || "ShopOnline",
    Dia_Chi_Cua_Hang: setting?.address || "",
    Dien_Thoai_Cua_Hang: setting?.phone || "",
    Email_Cua_Hang: setting?.email || "",
    Logo: imageTag(setting?.logo, "max-height:48px;max-width:160px"),
    Ngay_In: dateTime(new Date()),
    Nguoi_In: printedBy,
  };
}

/** Loads the values for one document. Returns the stock document type too, for the permission check. */
export async function loadPrintData(db: PrismaClient, type: PrintType, id: string, printedBy: string): Promise<{ data: PrintData; stockDocType?: string; title: string }> {
  const store = await storeFields(db, printedBy);

  if (type === "ORDER") {
    const order = await db.order.findUnique({ where: { id }, include: { items: true, payments: true, customer: true } });
    if (!order) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn hàng.");
    const paid = order.payments.reduce((sum, row) => sum + Number(row.amount), 0);
    const remaining = Math.max(0, Number(order.total) - paid);
    const methods = [...new Set(order.payments.map((row) => METHOD_LABELS[(row.method || "CASH").toUpperCase()] || row.method))];
    const setting = remaining > 0 ? await db.storeSetting.findUnique({ where: { id: "default" }, select: { bankBin: true, bankAccountNumber: true, bankAccountName: true } }) : null;
    const qrUrl = setting ? vietQrImageUrl(setting, { amount: remaining, addInfo: order.orderCode }) : null;
    return {
      title: `Hóa đơn ${order.orderCode}`,
      data: {
        fields: {
          ...store,
          Ma_Don_Hang: order.orderCode,
          Ngay_Tao: dateTime(order.createdAt),
          Kenh_Ban: CHANNEL_LABELS[order.channel] || order.channel,
          Ten_Khach_Hang: order.customer?.name || "Khách lẻ",
          Dien_Thoai_Khach: order.customer?.phone || "",
          Dia_Chi_Khach: order.customer?.address || "",
          Tong_So_Luong: String(order.items.reduce((sum, row) => sum + row.quantity, 0)),
          Tong_Tien_Hang: money(order.subtotal),
          Giam_Gia: money(order.discount),
          Phi_Giao_Hang: money(order.shippingFee),
          Thu_Khac: money(order.otherFees),
          Chi_Tiet_Thu_Khac: surchargeText(order.surcharges),
          Tong_Cong: money(order.total),
          Tong_Cong_Bang_Chu: vndInWords(Number(order.total)),
          Da_Thanh_Toan: money(paid),
          Con_Lai: money(remaining),
          Phuong_Thuc_Thanh_Toan: methods.join(", ") || "Chưa thanh toán",
          Ghi_Chu: order.note || "",
          QR_Thanh_Toan: qrUrl ? imageTag(qrUrl, "width:180px;margin-top:6px") : "",
        },
        items: order.items.map((row) => ({
          Ten_Hang: row.note ? `${row.productName} (${row.note})` : row.productName,
          Ma_Hang: row.sku || "",
          So_Luong: String(row.unitQuantity ?? row.quantity),
          Don_Vi_Tinh: row.unitName || "",
          Don_Gia: money(row.unitQuantity ? Number(row.total) / row.unitQuantity : row.salePrice),
          Thanh_Tien: money(row.total),
        })),
      },
    };
  }

  if (type === "TAB_BILL") {
    const tab = await db.tableOrder.findUnique({ where: { id }, include: { table: { select: { name: true } }, items: { where: { kitchenStatus: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" } } } });
    if (!tab) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu gọi món.");
    const subtotal = tab.items.reduce((sum, row) => sum + Number(row.price) * row.quantity, 0);
    const surcharges = await resolveSurcharges(db, null, subtotal);
    const otherFees = surcharges.reduce((sum, line) => sum + line.amount, 0);
    const total = subtotal + otherFees;
    const setting = total > 0 ? await db.storeSetting.findUnique({ where: { id: "default" }, select: { bankBin: true, bankAccountNumber: true, bankAccountName: true } }) : null;
    const qrUrl = setting ? vietQrImageUrl(setting, { amount: total, addInfo: tab.code }) : null;
    return {
      title: `Tạm tính ${tab.table.name}`,
      data: {
        fields: {
          ...store,
          Ma_Phieu: tab.code,
          Ten_Ban: tab.table.name,
          Gio_Vao: dateTime(tab.openedAt),
          So_Khach: String(tab.guests),
          Tong_So_Luong: String(tab.items.reduce((sum, row) => sum + row.quantity, 0)),
          Tong_Tien_Hang: money(subtotal),
          Thu_Khac: money(otherFees),
          Chi_Tiet_Thu_Khac: surchargeText(surcharges),
          Tong_Cong: money(total),
          Tong_Cong_Bang_Chu: vndInWords(total),
          Ghi_Chu: tab.note || "",
          QR_Thanh_Toan: qrUrl ? imageTag(qrUrl, "width:180px;margin-top:6px") : "",
        },
        items: tab.items.map((row) => {
          const note = [row.options, row.note].filter(Boolean).join(" · ");
          return { Ten_Hang: note ? `${row.productName} (${note})` : row.productName, Ma_Hang: "", So_Luong: String(row.quantity), Don_Vi_Tinh: row.unitName, Don_Gia: money(row.price), Thanh_Tien: money(Number(row.price) * row.quantity) };
        }),
      },
    };
  }

  if (type === "PURCHASE") {
    const purchase = await db.purchaseOrder.findUnique({ where: { id }, include: { items: true, supplier: true } });
    if (!purchase) throw new AdminFormError("NOT_FOUND", "Không tìm thấy đơn nhập.");
    return {
      title: `Phiếu nhập ${purchase.code}`,
      data: {
        fields: {
          ...store,
          Ma_Phieu: purchase.code,
          Ngay_Tao: dateTime(purchase.createdAt),
          Ngay_Nhan: dateTime(purchase.receivedAt),
          Trang_Thai: PURCHASE_STATUS[purchase.status] || purchase.status,
          Nha_Cung_Cap: purchase.supplier?.name || "Chưa chọn",
          Tong_So_Luong: String(purchase.items.reduce((sum, row) => sum + row.quantity, 0)),
          Tong_Tien_Hang: money(purchase.subtotal),
          Phi_Van_Chuyen: money(purchase.shippingFee),
          Giam_Gia: money(purchase.discount),
          Tong_Cong: money(purchase.total),
          Da_Tra: money(purchase.paidAmount),
          Tong_Cong_Bang_Chu: vndInWords(Number(purchase.total)),
          Ghi_Chu: purchase.note || "",
        },
        items: purchase.items.map((row) => ({ Ten_Hang: row.productName, Ma_Hang: row.sku || "", So_Luong: String(row.quantity), Don_Gia: money(row.costPrice), Thanh_Tien: money(row.total) })),
      },
    };
  }

  if (type === "STOCK_DOC") {
    const doc = await db.stockDocument.findUnique({ where: { id }, include: { items: { orderBy: { productName: "asc" } }, supplier: true } });
    if (!doc) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu.");
    const creator = doc.createdById ? await db.user.findUnique({ where: { id: doc.createdById }, select: { name: true } }) : null;
    return {
      title: `${STOCK_DOC_TITLES[doc.type]} ${doc.code}`,
      stockDocType: doc.type,
      data: {
        fields: {
          ...store,
          Loai_Phieu: STOCK_DOC_TITLES[doc.type],
          Ma_Phieu: doc.code,
          Ngay_Tao: dateTime(doc.createdAt),
          Ngay_Hoan_Thanh: dateTime(doc.completedAt),
          Trang_Thai: STOCK_DOC_STATUS[doc.status] || doc.status,
          Nguoi_Tao: creator?.name || "",
          Nha_Cung_Cap: doc.supplier?.name || "",
          Ly_Do: doc.reason || "",
          Tong_So_Luong: String(doc.totalQuantity),
          Tong_Gia_Tri: money(doc.totalValue),
          NCC_Can_Tra: money(doc.refundAmount),
          Ghi_Chu: doc.note || "",
        },
        items: doc.items.map((row) => ({
          Ten_Hang: row.productName,
          Ma_Hang: row.sku || "",
          Ton_Kho: String(row.systemQuantity),
          Thuc_Te: row.actualQuantity == null ? "" : String(row.actualQuantity),
          So_Luong: String(row.quantity),
          Don_Gia: money(row.unitCost),
          Thanh_Tien: money(row.total),
        })),
      },
    };
  }

  const voucher = await db.cashVoucher.findUnique({ where: { id } });
  if (!voucher) throw new AdminFormError("NOT_FOUND", "Không tìm thấy phiếu thu chi.");
  const receipt = voucher.type === "RECEIPT";
  return {
    title: `${receipt ? "Phiếu thu" : "Phiếu chi"} ${voucher.code}`,
    data: {
      fields: {
        ...store,
        Loai_Phieu: receipt ? "PHIẾU THU" : "PHIẾU CHI",
        Ma_Phieu: voucher.code,
        Ngay_Tao: dateTime(voucher.occurredAt),
        Quy: voucher.fund === "CASH" ? "Tiền mặt" : "Ngân hàng",
        Loai_Thu_Chi: voucher.category,
        Nhan_Doi_Tac: receipt ? "Người nộp tiền" : "Người nhận tiền",
        Doi_Tac: voucher.partnerName || "",
        So_Tien: money(voucher.amount),
        So_Tien_Bang_Chu: vndInWords(Number(voucher.amount)),
        Ghi_Chu: voucher.note || "",
        Trang_Thai: voucher.cancelledAt ? "Đã hủy" : "Đã thanh toán",
      },
      items: [],
    },
  };
}

/** The chosen template, else the type's default in the database, else the built-in default. */
export async function resolveTemplate(db: PrismaClient, type: PrintType, templateId?: string | null) {
  const chosen = templateId ? await db.printTemplate.findFirst({ where: { id: templateId, type: type as PrintTemplateType } }) : null;
  const stored = chosen || (await db.printTemplate.findFirst({ where: { type: type as PrintTemplateType }, orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }] }));
  if (stored) return { name: stored.name, paperSize: stored.paperSize, content: sanitizeTemplate(stored.content) };
  return DEFAULT_TEMPLATES[type];
}
