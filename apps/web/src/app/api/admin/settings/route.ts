import type { NextRequest } from "next/server";
import { AdminFormError } from "@/lib/admin-form";
import { prisma } from "@/lib/prisma";
import { redirectTo, redirectWithAdminError, requireAdminFormUser } from "@/lib/admin-api";
import { VIETQR_BANKS, vnDateFromIso } from "@/lib/store-settings";
import { updateStoreSetting, type StoreSettingInput } from "@/server/services/admin-system-service";
import { BUSINESS_TYPES } from "@/lib/business-types";

function text(formData: FormData, key: string) { return String(formData.get(key) || "").trim(); }
function money(formData: FormData, key: string) { return Math.max(0, Number(formData.get(key) || 0) || 0); }

const sections = ["store", "sales", "payment", "loyalty", "period-lock", "business-type"] as const;
type Section = (typeof sections)[number];

const sectionDescriptions: Record<Section, string> = {
  store: "Cập nhật thông tin cửa hàng",
  sales: "Cập nhật thiết lập bán hàng",
  payment: "Cập nhật thiết lập thanh toán mã QR",
  loyalty: "Cập nhật thiết lập tích điểm",
  "period-lock": "Cập nhật khóa sổ",
  "business-type": "Cập nhật ngành kinh doanh",
};

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const rawSection = text(formData, "section");
  const section = sections.find((item) => item === rawSection);
  const backPath = section ? `/admin/settings?tab=${section}` : "/admin/settings";
  try {
    const { user, response } = await requireAdminFormUser(request, formData, "settings:write", "/admin/settings");
    if (!user) return response;
    if (section === "business-type" && user.role !== "ADMIN") throw new AdminFormError("BUSINESS_RULE_ERROR", "Chỉ ADMIN được đổi ngành kinh doanh.");
    const data = section ? sectionData(section, formData) : legacyData(formData);
    await prisma.$transaction((tx) => updateStoreSetting(tx, data, user.id, section ? sectionDescriptions[section] : undefined));
    return redirectTo(request, `${backPath}${backPath.includes("?") ? "&" : "?"}saved=1`);
  } catch (error) {
    return redirectWithAdminError(request, backPath, error);
  }
}

function sectionData(section: Section, formData: FormData): StoreSettingInput {
  switch (section) {
    case "store":
      return {
        storeName: text(formData, "storeName") || "ShopOnline",
        logo: text(formData, "logo") || null,
        phone: text(formData, "phone") || null,
        email: text(formData, "email") || null,
        address: text(formData, "address") || null,
      };
    case "sales": {
      const rawDays = text(formData, "returnDays");
      const returnDays = rawDays ? Math.trunc(Number(rawDays)) : null;
      if (returnDays !== null && (!Number.isFinite(returnDays) || returnDays < 0 || returnDays > 3650)) throw new AdminFormError("VALIDATION_ERROR", "Thời hạn đổi trả từ 0 đến 3650 ngày (bỏ trống = không giới hạn).");
      return { shippingFee: money(formData, "shippingFee"), returnDays, allowOrderOutOfStock: formData.get("allowOrderOutOfStock") === "on" };
    }
    case "payment": {
      const bankBin = text(formData, "bankBin") || null;
      const bankAccountNumber = text(formData, "bankAccountNumber").replace(/\s+/g, "") || null;
      const bankAccountName = text(formData, "bankAccountName").toUpperCase() || null;
      if (bankBin && !VIETQR_BANKS.some((bank) => bank.bin === bankBin)) throw new AdminFormError("VALIDATION_ERROR", "Ngân hàng không hợp lệ.");
      if (bankAccountNumber && !/^[0-9A-Za-z]{4,30}$/.test(bankAccountNumber)) throw new AdminFormError("VALIDATION_ERROR", "Số tài khoản chỉ gồm chữ và số, 4-30 ký tự.");
      if (!!bankBin !== !!bankAccountNumber) throw new AdminFormError("VALIDATION_ERROR", "Cần chọn ngân hàng và nhập số tài khoản cùng lúc.");
      return { bankBin, bankAccountNumber, bankAccountName };
    }
    case "loyalty": {
      const loyaltyEarnAmount = Math.round(money(formData, "loyaltyEarnAmount"));
      const loyaltyPointValue = Math.round(money(formData, "loyaltyPointValue"));
      if (loyaltyEarnAmount < 1000) throw new AdminFormError("VALIDATION_ERROR", "Số tiền để được 1 điểm tối thiểu 1.000đ.");
      if (loyaltyPointValue < 1) throw new AdminFormError("VALIDATION_ERROR", "Giá trị 1 điểm phải lớn hơn 0.");
      if (loyaltyPointValue > loyaltyEarnAmount) throw new AdminFormError("VALIDATION_ERROR", "Giá trị 1 điểm không được lớn hơn số tiền để được 1 điểm.");
      return { loyaltyEnabled: formData.get("loyaltyEnabled") === "on", loyaltyEarnAmount, loyaltyPointValue };
    }
    case "period-lock": {
      const enabled = formData.get("periodLockEnabled") === "on";
      const dateValue = text(formData, "periodLockDate");
      if (enabled && !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) throw new AdminFormError("VALIDATION_ERROR", "Chọn ngày khóa sổ.");
      const periodLockDate = /^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? vnDateFromIso(dateValue) : null;
      if (enabled && periodLockDate && periodLockDate > new Date()) throw new AdminFormError("VALIDATION_ERROR", "Ngày khóa sổ không được ở tương lai.");
      return { periodLockEnabled: enabled, periodLockDate: enabled ? periodLockDate : null };
    }
    case "business-type": {
      const value = text(formData, "businessType");
      if (value && !Object.hasOwn(BUSINESS_TYPES, value)) throw new AdminFormError("VALIDATION_ERROR", "Ngành kinh doanh không hợp lệ.");
      return { businessType: value || null };
    }
  }
}

/** Older clients (and smoke scripts) post every field at once without a section. */
function legacyData(formData: FormData): StoreSettingInput {
  return {
    storeName: text(formData, "storeName") || "ShopOnline",
    logo: text(formData, "logo") || null,
    phone: text(formData, "phone") || null,
    email: text(formData, "email") || null,
    address: text(formData, "address") || null,
    shippingFee: money(formData, "shippingFee"),
    inventoryStrategy: text(formData, "inventoryStrategy") || "PREVENT_NEGATIVE",
  };
}
