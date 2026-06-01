export const CART_STORAGE_KEY = "shoponline.cart";
export const CART_UPDATED_EVENT = "shoponline:cart-updated";

export type StoredCartItem = {
  id: string;
  name: string;
  sku: string;
  price: number;
  quantity: number;
};

function normalizeCartItems(value: unknown): StoredCartItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Partial<StoredCartItem>;
      const id = String(row.id || "").trim();
      const name = String(row.name || "").trim();
      const quantity = Math.max(1, Number(row.quantity || 1));
      const price = Math.max(0, Number(row.price || 0));
      if (!id || !name || !Number.isFinite(quantity) || !Number.isFinite(price)) return null;
      return {
        id,
        name,
        sku: String(row.sku || "").trim(),
        price,
        quantity,
      };
    })
    .filter((item): item is StoredCartItem => Boolean(item));
}

export function readCartItems(): StoredCartItem[] {
  if (typeof window === "undefined") return [];
  try {
    return normalizeCartItems(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) || "[]"));
  } catch {
    return [];
  }
}

export function writeCartItems(items: StoredCartItem[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(normalizeCartItems(items)));
  window.dispatchEvent(new Event(CART_UPDATED_EVENT));
}

export function clearCartItems() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CART_STORAGE_KEY);
  window.dispatchEvent(new Event(CART_UPDATED_EVENT));
}
