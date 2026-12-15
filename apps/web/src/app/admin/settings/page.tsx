import { cookies } from "next/headers";
import { requireAdminPageUser } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session";
import { hoursAgo, isoFromVnDate, vnTodayIso } from "@/lib/store-settings";
import { BUSINESS_TYPES } from "@/lib/business-types";
import { SettingsClient, type SettingsTab } from "./SettingsClient";

export const dynamic = "force-dynamic";

const tabs: SettingsTab[] = ["store", "business-type", "branches", "sales", "payment", "loyalty", "print", "einvoice", "messaging", "surcharges", "website", "channels", "users", "period-lock", "audit"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const currentUser = await requireAdminPageUser("settings:read", "/admin/settings");
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || "";
  const tab = tabs.find((item) => item === first(params.tab)) || "store";

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE)?.value || "";
  const [setting, activeUsers, todayLogs, printTemplates, branches, einvoice, messaging, surcharges] = await Promise.all([
    prisma.storeSetting.upsert({ where: { id: "default" }, create: { id: "default", storeName: "ShopOnline" }, update: {} }),
    prisma.user.count({ where: { status: "ACTIVE" } }),
    prisma.activityLog.count({ where: { createdAt: { gte: hoursAgo(24) } } }),
    prisma.printTemplate.count(),
    prisma.branch.count({ where: { status: "ACTIVE" } }),
    prisma.integrationSetting.findUnique({ where: { key: "EINVOICE" }, select: { enabled: true, provider: true } }),
    prisma.integrationSetting.findUnique({ where: { key: "MESSAGING" }, select: { enabled: true, provider: true } }),
    prisma.surcharge.count({ where: { status: "ACTIVE" } }),
  ]);

  return (
    <SettingsClient
      tab={tab}
      today={vnTodayIso()}
      sessionToken={sessionToken}
      notice={first(params.saved) ? { tone: "success", text: "Đã lưu thiết lập." } : first(params.message) ? { tone: "error", text: first(params.message) } : null}
      stats={{ activeUsers, todayLogs, printTemplates, branches, einvoice: einvoice?.enabled ? `Đang bật (${einvoice.provider === "MOCK" ? "thử nghiệm nội bộ" : einvoice.provider})` : "Chưa bật", messaging: messaging?.enabled ? `Đang bật (${messaging.provider === "MOCK" ? "hộp thư thử nghiệm" : messaging.provider})` : "Chưa bật", surcharges: surcharges ? `${surcharges} khoản đang áp dụng` : "Chưa có khoản nào" }}
      setting={{
        storeName: setting.storeName,
        logo: setting.logo,
        phone: setting.phone,
        email: setting.email,
        address: setting.address,
        shippingFee: Number(setting.shippingFee),
        bankBin: setting.bankBin,
        bankAccountNumber: setting.bankAccountNumber,
        bankAccountName: setting.bankAccountName,
        periodLockEnabled: setting.periodLockEnabled,
        periodLockDate: isoFromVnDate(setting.periodLockDate),
        loyaltyEnabled: setting.loyaltyEnabled,
        loyaltyEarnAmount: setting.loyaltyEarnAmount,
        loyaltyPointValue: setting.loyaltyPointValue,
        returnDays: setting.returnDays,
        allowOrderOutOfStock: setting.allowOrderOutOfStock,
        businessType: setting.businessType,
      }}
      businessTypes={BUSINESS_TYPES}
      canEditBusinessType={currentUser.role === "ADMIN"}
    />
  );
}
