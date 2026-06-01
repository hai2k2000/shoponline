import type { ReactNode } from "react";
import { requireActivePageSession } from "@/lib/page-session";

export default async function CartLayout({ children }: { children: ReactNode }) {
  await requireActivePageSession("/cart");
  return children;
}
