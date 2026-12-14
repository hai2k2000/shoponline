"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { WifiOff } from "lucide-react";
import { vnTime } from "./time";

const PAGES = "m-pages-v1"; // cùng tên bộ nhớ với public/m-sw.js
const subscribe = (notify: () => void) => {
  addEventListener("online", notify);
  addEventListener("offline", notify);
  return () => { removeEventListener("online", notify); removeEventListener("offline", notify); };
};

/** Mất mạng: hiện dải "Đang offline" và khoá mọi nút, ô nhập (chỉ xem bản đã lưu). Có mạng: lưu trang đang xem để xem lại khi offline. */
export function OfflineGuard({ renderedAt, children }: { renderedAt: string; children: ReactNode }) {
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [savedAt, setSavedAt] = useState(renderedAt);

  useEffect(() => {
    // Chuyển trang trong app không qua service worker, nên tự lưu bản HTML mới của trang đang xem.
    if (!navigator.onLine || !("caches" in window)) return;
    const url = `${pathname}${search ? `?${search}` : ""}`;
    void caches.open(PAGES).then((cache) => cache.add(url)).then(() => setSavedAt(vnTime(new Date())), () => undefined);
  }, [pathname, search]);

  return (
    <>
      {offline ? <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-900"><WifiOff className="size-4 shrink-0" />Đang offline · dữ liệu lúc {savedAt}. Chỉ xem, chưa thao tác được.</p> : null}
      <fieldset disabled={offline} className="m-0 min-w-0 border-0 p-0">{children}</fieldset>
    </>
  );
}
