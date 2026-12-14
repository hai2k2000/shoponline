"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, X } from "lucide-react";

type InstallPrompt = Event & { prompt: () => Promise<void> };
const HIDE_KEY = "m-install-hidden";

/** Đăng ký service worker cho /m và nhắc cài ứng dụng ở màn Hôm nay (Android: nút cài; iPhone, Zalo/Facebook: hướng dẫn). */
export function InstallApp() {
  const pathname = usePathname();
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [hint, setHint] = useState("");

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/m-sw.js", { scope: "/m", updateViaCache: "none" }).catch(() => undefined);
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    if (standalone || localStorage.getItem(HIDE_KEY)) return;
    const agent = navigator.userAgent;
    const onPrompt = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const onInstalled = () => { setPrompt(null); setHint(""); };
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    // Trình duyệt trong Zalo/Facebook không cài được ứng dụng; iPhone chỉ cài qua Safari.
    const timer = setTimeout(() => setHint(
      /Zalo|FBAN|FBAV|FB_IAB|Instagram|Line\//i.test(agent) ? "Mở trang này bằng Chrome (Android) hoặc Safari (iPhone) để cài ứng dụng."
        : /iPhone|iPad|iPod/.test(agent) ? "Cài lên iPhone: mở bằng Safari, bấm nút Chia sẻ rồi chọn “Thêm vào MH chính”."
          : /Android/.test(agent) ? "Cài lên điện thoại: bấm ⋮ trên Chrome rồi chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”."
            : ""), 0);
    return () => { clearTimeout(timer); removeEventListener("beforeinstallprompt", onPrompt); removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (pathname !== "/m" || (!prompt && !hint)) return null;
  const hide = () => { localStorage.setItem(HIDE_KEY, "1"); setPrompt(null); setHint(""); };
  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">
      <div className="grid flex-1 gap-2">
        <p className="font-semibold">Cài Homestay NV lên điện thoại để mở nhanh như ứng dụng.</p>
        {prompt ? (
          <button type="button" onClick={() => void prompt.prompt().then(() => setPrompt(null))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 font-semibold text-white"><Download className="size-4" />Cài ứng dụng</button>
        ) : <p>{hint}</p>}
      </div>
      <button type="button" aria-label="Ẩn nhắc cài ứng dụng" onClick={hide} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-teal-800"><X className="size-4" /></button>
    </div>
  );
}
