import type { ReactNode } from "react";
import { requireActivePageSession } from "@/lib/page-session";

export default async function CheckoutLayout({ children }: { children: ReactNode }) {
  await requireActivePageSession("/checkout");
  return children;
}
