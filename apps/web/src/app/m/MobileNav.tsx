"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BedDouble, Home, Sparkles, Wrench } from "lucide-react";

const ITEMS = [
  { href: "/m", label: "Hôm nay", icon: Home },
  { href: "/m/rooms", label: "Phòng", icon: BedDouble },
  { href: "/m/housekeeping", label: "Dọn phòng", icon: Sparkles },
  { href: "/m/assets", label: "Báo hỏng", icon: Wrench },
];

export function MobileNav() {
  const pathname = usePathname();
  const building = useSearchParams().get("b");
  return (
    <nav aria-label="Điều hướng" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-md grid-cols-4">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/m" ? pathname === "/m" : pathname.startsWith(href);
          return (
            <Link key={href} href={building ? `${href}?b=${building}` : href} aria-current={active ? "page" : undefined} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? "text-teal-700" : "text-slate-500"}`}>
              <Icon className="size-6" />{label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
