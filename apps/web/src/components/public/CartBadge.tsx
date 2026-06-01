"use client";

import React from "react";
import { CART_UPDATED_EVENT, readCartItems } from "@/lib/cart-storage";

export function CartBadge() {
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    function update() {
      const items = readCartItems();
      setCount(items.reduce((sum, item) => sum + item.quantity, 0));
    }
    update();
    window.addEventListener("storage", update);
    window.addEventListener(CART_UPDATED_EVENT, update);
    window.addEventListener("focus", update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener(CART_UPDATED_EVENT, update);
      window.removeEventListener("focus", update);
    };
  }, []);
  return count > 0 ? (
    <span className="ml-1 inline-flex size-5 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}
