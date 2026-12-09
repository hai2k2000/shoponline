/**
 * Mẫu in kiểu KiotViet. Shared by the server (printing) and the browser (editor preview), so no server imports here.
 *
 * Syntax:
 * - {Ten_Bien} is replaced by an HTML-escaped value.
 * - {#items} ... {/items} repeats its content for every line (hàng hóa); item variables only work inside it.
 * Values are always escaped; only the few image variables (Logo, QR_Thanh_Toan) produce markup, built here from escaped URLs.
 */

export type PrintType = "ORDER" | "PURCHASE" | "STOCK_DOC" | "CASH_VOUCHER" | "TAB_BILL";
export type PaperSize = "K80" | "K58" | "A5" | "A4";
export type PrintValues = Record<string, string>;
export type PrintData = { fields: PrintValues; items: PrintValues[] };
export type Variable = { key: string; label: string; sample: string };

export const PRINT_TYPES: Array<{ value: PrintType; label: string }> = [
  { value: "ORDER", label: "Hóa đơn bán hàng" },
  { value: "PURCHASE", label: "Đơn nhập hàng" },
  { value: "STOCK_DOC", label: "Phiếu kho (kiểm kho, xuất hủy, trả hàng nhập)" },
  { value: "CASH_VOUCHER", label: "Phiếu thu / phiếu chi" },
  { value: "TAB_BILL", label: "Phiếu tạm tính (phòng bàn)" },
];

export const PAPER_SIZES: Array<{ value: PaperSize; label: string; page: string; width: string }> = [
  { value: "K80", label: "Khổ K80 (máy in nhiệt 80mm)", page: "80mm auto", width: "72mm" },
  { value: "K58", label: "Khổ K58 (máy in nhiệt 58mm)", page: "58mm auto", width: "50mm" },
  { value: "A5", label: "Khổ A5", page: "A5", width: "100%" },
  { value: "A4", label: "Khổ A4", page: "A4", width: "100%" },
];

export function paperSize(value: string | null | undefined) {
  return PAPER_SIZES.find((item) => item.value === value) || PAPER_SIZES[0];
}

const STORE_VARIABLES: Variable[] = [
  { key: "Ten_Cua_Hang", label: "Tên cửa hàng", sample: "ShopOnline" },
  { key: "Dia_Chi_Cua_Hang", label: "Địa chỉ cửa hàng", sample: "12 Nguyễn Huệ, Quận 1, TP.HCM" },
  { key: "Dien_Thoai_Cua_Hang", label: "Điện thoại cửa hàng", sample: "0909 123 456" },
  { key: "Email_Cua_Hang", label: "Email cửa hàng", sample: "lienhe@shoponline.vn" },
  { key: "Logo", label: "Logo (ảnh)", sample: "" },
  { key: "Ngay_In", label: "Thời gian in", sample: "08/12/2026 20:15" },
  { key: "Nguoi_In", label: "Người in", sample: "Nguyễn Văn A" },
];

const LINE_ITEM_VARIABLES: Variable[] = [
  { key: "STT", label: "Số thứ tự", sample: "1" },
  { key: "Ten_Hang", label: "Tên hàng", sample: "Cà phê sữa đá" },
  { key: "Ma_Hang", label: "Mã hàng", sample: "CF001" },
  { key: "So_Luong", label: "Số lượng", sample: "2" },
  { key: "Don_Gia", label: "Đơn giá", sample: "29.000" },
  { key: "Thanh_Tien", label: "Thành tiền", sample: "58.000" },
];

export const PRINT_VARIABLES: Record<PrintType, { fields: Variable[]; items: Variable[] }> = {
  ORDER: {
    fields: [
      ...STORE_VARIABLES,
      { key: "Ma_Don_Hang", label: "Mã đơn hàng", sample: "SO20261208AB12" },
      { key: "Ngay_Tao", label: "Ngày tạo", sample: "08/12/2026 19:30" },
      { key: "Kenh_Ban", label: "Kênh bán", sample: "Tại quầy" },
      { key: "Ten_Khach_Hang", label: "Tên khách hàng", sample: "Nguyễn Minh Anh" },
      { key: "Dien_Thoai_Khach", label: "Điện thoại khách", sample: "0912 345 678" },
      { key: "Dia_Chi_Khach", label: "Địa chỉ khách", sample: "45 Lê Lợi, Quận 1" },
      { key: "Tong_So_Luong", label: "Tổng số lượng", sample: "3" },
      { key: "Tong_Tien_Hang", label: "Tổng tiền hàng", sample: "87.000" },
      { key: "Giam_Gia", label: "Giảm giá", sample: "5.000" },
      { key: "Phi_Giao_Hang", label: "Phí giao hàng", sample: "0" },
      { key: "Thu_Khac", label: "Thu khác (tổng)", sample: "4.100" },
      { key: "Chi_Tiet_Thu_Khac", label: "Chi tiết thu khác", sample: "Phí dịch vụ 5%: 4.100" },
      { key: "Tong_Cong", label: "Khách cần trả", sample: "86.100" },
      { key: "Tong_Cong_Bang_Chu", label: "Khách cần trả bằng chữ", sample: "Tám mươi hai nghìn đồng" },
      { key: "Da_Thanh_Toan", label: "Khách đã trả", sample: "82.000" },
      { key: "Con_Lai", label: "Còn lại", sample: "0" },
      { key: "Phuong_Thuc_Thanh_Toan", label: "Phương thức thanh toán", sample: "Tiền mặt" },
      { key: "Ghi_Chu", label: "Ghi chú", sample: "Ít đá" },
      { key: "QR_Thanh_Toan", label: "Mã QR chuyển khoản phần còn lại (ảnh)", sample: "" },
    ],
    items: [...LINE_ITEM_VARIABLES, { key: "Don_Vi_Tinh", label: "Đơn vị tính", sample: "Ly" }],
  },
  PURCHASE: {
    fields: [
      ...STORE_VARIABLES,
      { key: "Ma_Phieu", label: "Mã đơn nhập", sample: "PO20261208XY34" },
      { key: "Ngay_Tao", label: "Ngày tạo", sample: "08/12/2026 09:00" },
      { key: "Ngay_Nhan", label: "Ngày nhận hàng", sample: "08/12/2026 15:00" },
      { key: "Trang_Thai", label: "Trạng thái", sample: "Đã nhận" },
      { key: "Nha_Cung_Cap", label: "Nhà cung cấp", sample: "Công ty Cà phê Cao Nguyên" },
      { key: "Tong_So_Luong", label: "Tổng số lượng", sample: "20" },
      { key: "Tong_Tien_Hang", label: "Tổng tiền hàng", sample: "1.200.000" },
      { key: "Phi_Van_Chuyen", label: "Chi phí nhập hàng", sample: "30.000" },
      { key: "Giam_Gia", label: "Giảm giá", sample: "10.000" },
      { key: "Da_Tra", label: "Đã trả nhà cung cấp", sample: "500.000" },
      { key: "Tong_Cong", label: "Tổng cộng", sample: "1.230.000" },
      { key: "Tong_Cong_Bang_Chu", label: "Tổng cộng bằng chữ", sample: "Một triệu hai trăm ba mươi nghìn đồng" },
      { key: "Ghi_Chu", label: "Ghi chú", sample: "" },
    ],
    items: LINE_ITEM_VARIABLES,
  },
  STOCK_DOC: {
    fields: [
      ...STORE_VARIABLES,
      { key: "Loai_Phieu", label: "Tên phiếu", sample: "PHIẾU XUẤT HỦY" },
      { key: "Ma_Phieu", label: "Mã phiếu", sample: "XH261208AB12" },
      { key: "Ngay_Tao", label: "Ngày tạo", sample: "08/12/2026 18:00" },
      { key: "Ngay_Hoan_Thanh", label: "Ngày hoàn thành", sample: "08/12/2026 18:05" },
      { key: "Trang_Thai", label: "Trạng thái", sample: "Hoàn thành" },
      { key: "Nguoi_Tao", label: "Người tạo", sample: "Nguyễn Văn A" },
      { key: "Nha_Cung_Cap", label: "Nhà cung cấp (trả hàng nhập)", sample: "" },
      { key: "Ly_Do", label: "Lý do (xuất hủy)", sample: "Hàng hỏng" },
      { key: "Tong_So_Luong", label: "Tổng số lượng / chênh lệch", sample: "3" },
      { key: "Tong_Gia_Tri", label: "Tổng giá trị", sample: "54.000" },
      { key: "NCC_Can_Tra", label: "NCC cần trả lại", sample: "0" },
      { key: "Ghi_Chu", label: "Ghi chú", sample: "" },
    ],
    items: [
      ...LINE_ITEM_VARIABLES.filter((item) => !["Don_Gia", "Thanh_Tien"].includes(item.key)),
      { key: "Ton_Kho", label: "Tồn kho", sample: "10" },
      { key: "Thuc_Te", label: "Thực tế (kiểm kho)", sample: "" },
      { key: "Don_Gia", label: "Giá vốn / giá trả", sample: "18.000" },
      { key: "Thanh_Tien", label: "Giá trị", sample: "54.000" },
    ],
  },
  CASH_VOUCHER: {
    fields: [
      ...STORE_VARIABLES,
      { key: "Loai_Phieu", label: "Tên phiếu", sample: "PHIẾU THU" },
      { key: "Ma_Phieu", label: "Mã phiếu", sample: "PT261208AB12" },
      { key: "Ngay_Tao", label: "Thời gian", sample: "08/12/2026 20:00" },
      { key: "Quy", label: "Quỹ", sample: "Tiền mặt" },
      { key: "Loai_Thu_Chi", label: "Loại thu chi", sample: "Khách trả nợ" },
      { key: "Nhan_Doi_Tac", label: "Nhãn người nộp/nhận", sample: "Người nộp tiền" },
      { key: "Doi_Tac", label: "Người nộp / người nhận", sample: "Nguyễn Minh Anh" },
      { key: "So_Tien", label: "Số tiền", sample: "500.000" },
      { key: "So_Tien_Bang_Chu", label: "Số tiền bằng chữ", sample: "Năm trăm nghìn đồng" },
      { key: "Ghi_Chu", label: "Ghi chú", sample: "" },
      { key: "Trang_Thai", label: "Trạng thái", sample: "Đã thanh toán" },
    ],
    items: [],
  },
  TAB_BILL: {
    fields: [
      ...STORE_VARIABLES,
      { key: "Ma_Phieu", label: "Mã phiếu gọi món", sample: "PG261209AB12" },
      { key: "Ten_Ban", label: "Phòng/bàn", sample: "Bàn 5" },
      { key: "Gio_Vao", label: "Giờ vào", sample: "09/12/2026 19:30" },
      { key: "So_Khach", label: "Số khách", sample: "4" },
      { key: "Tong_So_Luong", label: "Tổng số lượng", sample: "5" },
      { key: "Tong_Tien_Hang", label: "Tổng tiền hàng", sample: "182.000" },
      { key: "Thu_Khac", label: "Thu khác (tổng)", sample: "9.100" },
      { key: "Chi_Tiet_Thu_Khac", label: "Chi tiết thu khác", sample: "Phí dịch vụ 5%: 9.100" },
      { key: "Tong_Cong", label: "Tạm tính", sample: "191.100" },
      { key: "Tong_Cong_Bang_Chu", label: "Tạm tính bằng chữ", sample: "Một trăm chín mươi mốt nghìn một trăm đồng" },
      { key: "Ghi_Chu", label: "Ghi chú", sample: "" },
      { key: "QR_Thanh_Toan", label: "Mã QR chuyển khoản (ảnh)", sample: "" },
    ],
    items: [...LINE_ITEM_VARIABLES, { key: "Don_Vi_Tinh", label: "Đơn vị tính", sample: "Ly" }],
  },
};

const RAW_HTML_KEYS = new Set(["Logo", "QR_Thanh_Toan"]);

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Builds an <img> for an image variable; only http(s) and data:image URLs are kept. */
export function imageTag(url: string | null | undefined, style: string) {
  const value = (url || "").trim();
  if (!/^https?:\/\//i.test(value) && !/^data:image\//i.test(value) && !value.startsWith("/")) return "";
  return `<img src="${escapeHtml(value)}" alt="" style="${escapeHtml(style)}" />`;
}

function replaceVariables(text: string, values: PrintValues) {
  return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (match, key: string) => {
    if (!(key in values)) return match;
    return RAW_HTML_KEYS.has(key) ? values[key] : escapeHtml(values[key]);
  });
}

export function renderTemplate(content: string, data: PrintData) {
  const withItems = content.replace(/\{#items\}([\s\S]*?)\{\/items\}/g, (_match, block: string) =>
    data.items.map((item, index) => replaceVariables(block, { ...data.fields, STT: String(index + 1), ...item })).join(""),
  );
  return replaceVariables(withItems, data.fields);
}

/**
 * Defense in depth: templates are written by managers, but printing runs for every staff member.
 * The print page also sends a CSP that blocks scripts, so this only needs to drop the obvious vectors.
 */
export function sanitizeTemplate(content: string) {
  return content
    .replace(/<\s*(script|iframe|object|embed|noscript|template)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*\/?\s*(script|iframe|object|embed|link|meta|base|form|noscript|template)\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["']?)\s*javascript:[^"'\s>]*\2/gi, "");
}

export function sampleData(type: PrintType): PrintData {
  const fields: PrintValues = {};
  for (const variable of PRINT_VARIABLES[type].fields) fields[variable.key] = variable.sample;
  const itemSample = (index: number): PrintValues => {
    const row: PrintValues = {};
    for (const variable of PRINT_VARIABLES[type].items) row[variable.key] = variable.sample;
    if (index === 1) Object.assign(row, { Ten_Hang: "Bánh croissant", Ma_Hang: "BK001", So_Luong: "1", Don_Gia: "29.000", Thanh_Tien: "29.000" });
    return row;
  };
  return { fields, items: PRINT_VARIABLES[type].items.length ? [itemSample(0), itemSample(1)] : [] };
}

const thermalStyle = `<style>
  body { font-family: Arial, sans-serif; font-size: 12px; color: #000; }
  .center { text-align: center; } .right { text-align: right; } .bold { font-weight: bold; }
  table { width: 100%; border-collapse: collapse; } td, th { padding: 2px 0; vertical-align: top; }
  .line { border-top: 1px dashed #000; margin: 6px 0; }
</style>`;

const sheetStyle = `<style>
  body { font-family: Arial, sans-serif; font-size: 13px; color: #000; }
  .center { text-align: center; } .right { text-align: right; } .bold { font-weight: bold; }
  table { width: 100%; border-collapse: collapse; } .grid td, .grid th { border: 1px solid #333; padding: 4px 6px; }
  .grid th { background: #f2f2f2; } .sign td { text-align: center; padding-top: 24px; height: 80px; vertical-align: top; }
</style>`;

export const DEFAULT_TEMPLATES: Record<PrintType, { name: string; paperSize: PaperSize; content: string }> = {
  ORDER: {
    name: "Hóa đơn K80",
    paperSize: "K80",
    content: `${thermalStyle}
<div class="center">{Logo}</div>
<div class="center bold" style="font-size:15px">{Ten_Cua_Hang}</div>
<div class="center">{Dia_Chi_Cua_Hang}</div>
<div class="center">ĐT: {Dien_Thoai_Cua_Hang}</div>
<div class="line"></div>
<div class="center bold" style="font-size:14px">HÓA ĐƠN BÁN HÀNG</div>
<div class="center">Số: {Ma_Don_Hang} · {Ngay_Tao}</div>
<div>Khách hàng: {Ten_Khach_Hang} {Dien_Thoai_Khach}</div>
<div class="line"></div>
<table>
  <tr class="bold"><td>Hàng</td><td class="right">SL</td><td class="right">Đ.giá</td><td class="right">T.tiền</td></tr>
  {#items}<tr><td colspan="4">{Ten_Hang}</td></tr><tr><td></td><td class="right">{So_Luong} {Don_Vi_Tinh}</td><td class="right">{Don_Gia}</td><td class="right">{Thanh_Tien}</td></tr>{/items}
</table>
<div class="line"></div>
<table>
  <tr><td>Tổng tiền hàng</td><td class="right">{Tong_Tien_Hang}</td></tr>
  <tr><td>Giảm giá</td><td class="right">{Giam_Gia}</td></tr>
  <tr><td>Phí giao hàng</td><td class="right">{Phi_Giao_Hang}</td></tr>
  <tr><td>Thu khác</td><td class="right">{Thu_Khac}</td></tr>
  <tr class="bold"><td>Khách cần trả</td><td class="right">{Tong_Cong}</td></tr>
  <tr><td>Khách đã trả ({Phuong_Thuc_Thanh_Toan})</td><td class="right">{Da_Thanh_Toan}</td></tr>
  <tr><td>Còn lại</td><td class="right">{Con_Lai}</td></tr>
</table>
<div class="center">{QR_Thanh_Toan}</div>
<div class="line"></div>
<div class="center">Cảm ơn quý khách và hẹn gặp lại!</div>`,
  },
  PURCHASE: {
    name: "Phiếu nhập A4",
    paperSize: "A4",
    content: `${sheetStyle}
<table><tr><td><div class="bold">{Ten_Cua_Hang}</div><div>{Dia_Chi_Cua_Hang}</div><div>ĐT: {Dien_Thoai_Cua_Hang}</div></td><td class="right">Ngày in: {Ngay_In}</td></tr></table>
<h2 class="center">PHIẾU NHẬP HÀNG</h2>
<div class="center">Mã phiếu: {Ma_Phieu} · Ngày tạo: {Ngay_Tao}</div>
<p>Nhà cung cấp: <b>{Nha_Cung_Cap}</b> · Trạng thái: {Trang_Thai} · Ngày nhận: {Ngay_Nhan}</p>
<table class="grid">
  <tr><th>STT</th><th>Mã hàng</th><th>Tên hàng</th><th class="right">Số lượng</th><th class="right">Đơn giá</th><th class="right">Thành tiền</th></tr>
  {#items}<tr><td class="center">{STT}</td><td>{Ma_Hang}</td><td>{Ten_Hang}</td><td class="right">{So_Luong}</td><td class="right">{Don_Gia}</td><td class="right">{Thanh_Tien}</td></tr>{/items}
</table>
<table style="margin-top:8px">
  <tr><td class="right">Tổng số lượng: <b>{Tong_So_Luong}</b></td></tr>
  <tr><td class="right">Tổng tiền hàng: {Tong_Tien_Hang} · Giảm giá: {Giam_Gia} · Chi phí nhập hàng: {Phi_Van_Chuyen}</td></tr>
  <tr><td class="right bold">Tổng cộng: {Tong_Cong}</td></tr>
  <tr><td class="right"><i>Bằng chữ: {Tong_Cong_Bang_Chu}</i></td></tr>
</table>
<p>Ghi chú: {Ghi_Chu}</p>
<table class="sign"><tr><td><b>Người lập phiếu</b><br/><i>(Ký, họ tên)</i></td><td><b>Người giao hàng</b><br/><i>(Ký, họ tên)</i></td><td><b>Thủ kho</b><br/><i>(Ký, họ tên)</i></td></tr></table>`,
  },
  STOCK_DOC: {
    name: "Phiếu kho A4",
    paperSize: "A4",
    content: `${sheetStyle}
<table><tr><td><div class="bold">{Ten_Cua_Hang}</div><div>{Dia_Chi_Cua_Hang}</div></td><td class="right">Ngày in: {Ngay_In}</td></tr></table>
<h2 class="center">{Loai_Phieu}</h2>
<div class="center">Mã phiếu: {Ma_Phieu} · Ngày tạo: {Ngay_Tao} · Trạng thái: {Trang_Thai}</div>
<p>Người tạo: {Nguoi_Tao} · Hoàn thành: {Ngay_Hoan_Thanh}</p>
<p>Nhà cung cấp: {Nha_Cung_Cap} · Lý do: {Ly_Do}</p>
<table class="grid">
  <tr><th>STT</th><th>Mã hàng</th><th>Tên hàng</th><th class="right">Tồn kho</th><th class="right">Thực tế</th><th class="right">Số lượng</th><th class="right">Đơn giá</th><th class="right">Giá trị</th></tr>
  {#items}<tr><td class="center">{STT}</td><td>{Ma_Hang}</td><td>{Ten_Hang}</td><td class="right">{Ton_Kho}</td><td class="right">{Thuc_Te}</td><td class="right">{So_Luong}</td><td class="right">{Don_Gia}</td><td class="right">{Thanh_Tien}</td></tr>{/items}
</table>
<p class="right">Tổng số lượng: <b>{Tong_So_Luong}</b> · Tổng giá trị: <b>{Tong_Gia_Tri}</b> · NCC cần trả: {NCC_Can_Tra}</p>
<p>Ghi chú: {Ghi_Chu}</p>
<table class="sign"><tr><td><b>Người lập phiếu</b><br/><i>(Ký, họ tên)</i></td><td><b>Thủ kho</b><br/><i>(Ký, họ tên)</i></td><td><b>Quản lý</b><br/><i>(Ký, họ tên)</i></td></tr></table>`,
  },
  CASH_VOUCHER: {
    name: "Phiếu thu chi A5",
    paperSize: "A5",
    content: `${sheetStyle}
<table><tr><td><div class="bold">{Ten_Cua_Hang}</div><div>{Dia_Chi_Cua_Hang}</div></td><td class="right">Mã phiếu: <b>{Ma_Phieu}</b></td></tr></table>
<h2 class="center">{Loai_Phieu}</h2>
<div class="center">{Ngay_Tao}</div>
<p>{Nhan_Doi_Tac}: <b>{Doi_Tac}</b></p>
<p>Lý do: {Loai_Thu_Chi} · Quỹ: {Quy}</p>
<p>Số tiền: <b>{So_Tien}</b> đồng</p>
<p>Bằng chữ: <i>{So_Tien_Bang_Chu}</i></p>
<p>Ghi chú: {Ghi_Chu}</p>
<table class="sign"><tr><td><b>Người lập phiếu</b><br/><i>(Ký, họ tên)</i></td><td><b>{Nhan_Doi_Tac}</b><br/><i>(Ký, họ tên)</i></td><td><b>Thủ quỹ</b><br/><i>(Ký, họ tên)</i></td></tr></table>`,
  },
  TAB_BILL: {
    name: "Tạm tính K80",
    paperSize: "K80",
    content: `${thermalStyle}
<div class="center bold" style="font-size:15px">{Ten_Cua_Hang}</div>
<div class="center">{Dia_Chi_Cua_Hang}</div>
<div class="line"></div>
<div class="center bold" style="font-size:14px">PHIẾU TẠM TÍNH</div>
<div class="center">{Ten_Ban} · {Ma_Phieu}</div>
<div>Giờ vào: {Gio_Vao} · Khách: {So_Khach}</div>
<div>Giờ in: {Ngay_In}</div>
<div class="line"></div>
<table>
  <tr class="bold"><td>Món</td><td class="right">SL</td><td class="right">Đ.giá</td><td class="right">T.tiền</td></tr>
  {#items}<tr><td colspan="4">{Ten_Hang}</td></tr><tr><td></td><td class="right">{So_Luong}</td><td class="right">{Don_Gia}</td><td class="right">{Thanh_Tien}</td></tr>{/items}
</table>
<div class="line"></div>
<table>
  <tr><td>Tổng tiền hàng</td><td class="right">{Tong_Tien_Hang}</td></tr>
  <tr><td>Thu khác</td><td class="right">{Thu_Khac}</td></tr>
  <tr class="bold"><td>Tạm tính</td><td class="right">{Tong_Cong}</td></tr>
</table>
<div>{Chi_Tiet_Thu_Khac}</div>
<div class="center">{QR_Thanh_Toan}</div>
<div class="line"></div>
<div class="center">Phiếu tạm tính, chưa phải hóa đơn thanh toán.</div>`,
  },
};

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const UNITS = ["", " nghìn", " triệu", " tỷ", " nghìn tỷ", " triệu tỷ"];

function readTriple(value: number, full: boolean) {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const ones = value % 10;
  const parts: string[] = [];
  if (full || hundreds > 0) parts.push(`${DIGITS[hundreds]} trăm`);
  if (tens > 1) {
    parts.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) parts.push("mốt");
    else if (ones === 4) parts.push("tư");
    else if (ones === 5) parts.push("lăm");
    else if (ones > 0) parts.push(DIGITS[ones]);
  } else if (tens === 1) {
    parts.push("mười");
    if (ones === 5) parts.push("lăm");
    else if (ones > 0) parts.push(DIGITS[ones]);
  } else if (ones > 0) {
    if (full || hundreds > 0) parts.push("lẻ");
    parts.push(DIGITS[ones]);
  }
  return parts.join(" ");
}

/** 1250000 -> "Một triệu hai trăm năm mươi nghìn đồng". */
export function vndInWords(amount: number) {
  let value = Math.round(Math.abs(amount));
  if (value === 0) return "Không đồng";
  const groups: number[] = [];
  while (value > 0) {
    groups.push(value % 1000);
    value = Math.floor(value / 1000);
  }
  const words: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    if (groups[index] === 0) continue;
    words.push(readTriple(groups[index], index < groups.length - 1) + UNITS[index]);
  }
  const text = `${amount < 0 ? "âm " : ""}${words.join(" ")} đồng`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** URL of the printable page for one document (opens the print dialog). */
export function printHref(type: PrintType, id: string) {
  return `/api/admin/print?type=${type}&id=${encodeURIComponent(id)}`;
}
