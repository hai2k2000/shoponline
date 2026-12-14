export const FEATURE_LABELS = {
  tables: "Phòng bàn và thu ngân phòng bàn",
  kitchen: "Bếp",
  reservations: "Đặt bàn",
  dishOptions: "Tùy chọn món",
  qrOrdering: "Gọi món qua QR",
  productions: "Sản xuất và định lượng",
  variants: "Biến thể và thương hiệu",
  barcodeLabels: "Tem mã vạch",
  customerOrders: "Đặt hàng",
  batches: "Lô và hạn sử dụng",
  weighing: "Bán theo cân",
  quickSale: "Thu ngân bán nhanh",
  rooms: "Phòng lưu trú",
  store: "Bán lẻ: thu ngân, giao hàng, trả hàng, kênh bán online, chuyển hàng, xuất dùng nội bộ, bảng giá hàng hóa",
} as const;

export type FeatureKey = keyof typeof FEATURE_LABELS;
export type BusinessType = { label: string; features: FeatureKey[] };

export const BUSINESS_TYPES: Record<string, BusinessType> = {
  FNB: { label: "Ăn uống / Cafe", features: ["tables", "kitchen", "reservations", "dishOptions", "qrOrdering", "productions", "store"] },
  GROCERY: { label: "Tạp hóa", features: ["barcodeLabels", "customerOrders", "batches", "weighing", "quickSale", "store"] },
  FASHION: { label: "Thời trang", features: ["variants", "barcodeLabels", "customerOrders", "store"] },
  HOMESTAY: { label: "Homestay / Lưu trú", features: ["rooms"] },
};

export function hasFeature(businessType: string | null | undefined, key: FeatureKey) {
  if (businessType == null) return true;
  return Object.hasOwn(BUSINESS_TYPES, businessType) && BUSINESS_TYPES[businessType].features.includes(key);
}

export function businessTypeLabel(businessType: string | null | undefined) {
  return businessType ? BUSINESS_TYPES[businessType]?.label || businessType : "Tất cả tính năng";
}
