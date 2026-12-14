import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { InstallApp } from "./InstallApp";
import { MobileNav } from "./MobileNav";
import { OfflineGuard } from "./OfflineGuard";
import { vnTime } from "./time";

export const metadata: Metadata = {
  title: "Homestay NV",
  manifest: "/m/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Homestay NV", statusBarStyle: "default" },
  icons: { apple: "/m/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0f766e", width: "device-width", initialScale: 1, viewportFit: "cover" };

/** Bản mobile nội bộ cho nhân viên homestay (cài lên màn hình như app). */
export default function MobileLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between bg-teal-700 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
          <span className="text-base font-bold">Homestay NV</span>
          <Link href="/admin/dashboard" className="rounded-md px-2 py-1 text-xs font-semibold text-teal-50 underline-offset-2 hover:underline">Bản đầy đủ</Link>
        </header>
        <main className="flex-1 px-4 pb-28 pt-4"><InstallApp /><Suspense fallback={children}><OfflineGuard renderedAt={vnTime(new Date())}>{children}</OfflineGuard></Suspense></main>
        <Suspense fallback={null}><MobileNav /></Suspense>
      </div>
    </div>
  );
}
