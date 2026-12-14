"use client";

import { PromotionPicker, type PromotionPreview } from "./PromotionPicker";
import type { AppliedPromotion } from "@/server/services/promotion-engine";
import { printHref } from "@/lib/print-templates";
import { EMPTY_SPLIT, SPLIT_METHODS, SplitPaymentFields, splitSummary } from "@/components/admin/SplitPayment";
import { DeliveryFields, type DeliveryFieldsValue, type DeliveryPartnerOption } from "@/components/admin/DeliveryFields";

import { surchargeAmount, type SurchargeView } from "@/lib/surcharge";
import { DishOptionPicker, type DishOptionGroupView } from "@/components/admin/DishOptionPicker";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeftRight, Banknote, ClipboardList, Cake, CreditCard, Minus, Plus, Printer, QrCode, Search, ShoppingBag, Trash2, User, X } from "lucide-react";
import { VietQrBox } from "@/components/VietQrBox";
import { ShiftControl } from "./ShiftControl";
import { CounterReturnModal, type ExchangeDraft } from "./CounterReturnModal";
import { OpenOrdersModal, SaveOrderModal, type OpenCustomerOrder } from "./CustomerOrderModals";
import { hasBankInfo, type BankInfo } from "@/lib/store-settings";
import { formatGrams, kgTextToGrams, parseScaleBarcode, perKg } from "@/lib/weight";
import { parseQuantityPrefix } from "@/lib/pos-search";

type ProductUnitOption = { id: string; name: string; conversion: number; price: number; sku: string | null };
type Product = { id: string; name: string; sku: string; barcode: string | null; price: number; listPrice: number; thumbnail: string | null; categoryId: string | null; categoryName: string | null; available: number; unit: string; units: ProductUnitOption[]; optionGroups: DishOptionGroupView[]; soldOut: boolean; soldByWeight: boolean; scaleCode: string | null };
type Customer = { id: string; name: string; phone: string | null; points: number; birthdayToday: boolean; groupId: string | null; groupName: string | null; groupDiscount: number };
type PriceBookOption = { id: string; name: string; customerGroupId: string | null; prices: Record<string, number> };
type CartLine = { productId: string; unitId: string | null; quantity: number; optionIds: string[]; optionLabel: string; extra: number; /** Giá đã chốt ở đơn đặt hàng. */ fixedPrice?: number };
type Loyalty = { enabled: boolean; pointValue: number };
type PaymentMethod = "CASH" | "TRANSFER" | "CARD";
type Sale = {
  promotions?: AppliedPromotion[];
  orderId: string;
  orderCode: string;
  createdAt: string;
  customerName: string | null;
  items: Array<{ productId: string; baseQuantity: number; name: string; sku: string; quantity: number; unit: string; price: number; total: number; note?: string | null }>;
  priceBookName: string | null;
  subtotal: number;
  discount: number;
  otherFees: number;
  surcharges: Array<{ id: string; name: string; amount: number }>;
  pointsUsed: number;
  pointsDiscount: number;
  pointsEarned: number;
  customerPoints: number | null;
  total: number;
  paid: number;
  debt: number;
  change: number;
  paymentMethod: PaymentMethod;
  splits?: Array<{ method: string; amount: number }>;
  /** Tiền hàng trả đã trừ (đổi hàng). */
  prepaid?: number;
  exchanged?: { code: string; fromOrderCode: string; refund: number; fee: number; credit: number; cashOut: number } | null;
  fromOrder?: { code: string; deposit: number; excess: number };
};

const methods: { value: PaymentMethod; label: string; icon: typeof Banknote }[] = [
  { value: "CASH", label: "Tiền mặt", icon: Banknote },
  { value: "TRANSFER", label: "Chuyển khoản", icon: QrCode },
  { value: "CARD", label: "Thẻ", icon: CreditCard },
];
const methodLabel = (method: PaymentMethod) => methods.find((item) => item.value === method)?.label || method;
const money = (value: number) => new Intl.NumberFormat("vi-VN").format(Math.round(value));
const fieldClass = "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

function transferReference() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString();
  return `POS${now.slice(2, 4)}${now.slice(5, 7)}${now.slice(8, 10)}${now.slice(11, 13)}${now.slice(14, 16)}${now.slice(17, 19)}`;
}

const lineKey = (line: { productId: string; unitId: string | null; optionIds?: string[] }) => `${line.productId}:${line.unitId || ""}:${(line.optionIds || []).join(",")}`;

const QUICK_MODE_KEY = "shoponline.pos.quickMode";

function subscribeQuickMode(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(QUICK_MODE_KEY, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(QUICK_MODE_KEY, onChange);
  };
}

function readQuickMode() {
  return window.localStorage.getItem(QUICK_MODE_KEY) === "1";
}

function setQuickMode(on: boolean) {
  window.localStorage.setItem(QUICK_MODE_KEY, on ? "1" : "0");
  window.dispatchEvent(new Event(QUICK_MODE_KEY));
}

function availableText(product: Product) {
  return product.soldByWeight ? formatGrams(product.available) : `${product.available} ${product.unit}`;
}

export function PosClient({ products: initialProducts, customers: initialCustomers, priceBooks = [], loyalty, store, bank, cashier, surcharges = [], canOverrideReturns = false, initialOrderId = null, deliveryPartners = [], customerOrdersEnabled = true, dishOptionsEnabled = true, quickSaleEnabled = false }: { products: Product[]; customers: Customer[]; priceBooks?: PriceBookOption[]; loyalty: Loyalty; store: { name: string; address: string | null; phone: string | null }; bank: BankInfo | null; cashier: string; surcharges?: SurchargeView[]; canOverrideReturns?: boolean; initialOrderId?: string | null; deliveryPartners?: DeliveryPartnerOption[]; customerOrdersEnabled?: boolean; dishOptionsEnabled?: boolean; quickSaleEnabled?: boolean }) {
  const [delivery, setDelivery] = useState<DeliveryFieldsValue | null>(null);
  const [customers, setCustomers] = useState(initialCustomers);
  const [products, setProducts] = useState(initialProducts);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [picking, setPicking] = useState<Product | null>(null);
  const [priceBookId, setPriceBookId] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [promotionIds, setPromotionIds] = useState<string[]>([]);
  const [voucherCode, setVoucherCode] = useState("");
  const [promotionPreview, setPromotionPreview] = useState<PromotionPreview | null>(null);
  const [promotionError, setPromotionError] = useState("");
  const [previewPayload, setPreviewPayload] = useState("");
  const [discount, setDiscount] = useState(0);
  const [surchargeIds, setSurchargeIds] = useState<string[]>(() => surcharges.filter((item) => item.autoApply).map((item) => item.id));
  const [groupDiscountOn, setGroupDiscountOn] = useState(false);
  const [pointsToUse, setPointsToUse] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [cashReceived, setCashReceived] = useState<number | null>(null);
  const [splitOn, setSplitOn] = useState(false);
  const [parts, setParts] = useState(EMPTY_SPLIT);
  const [payPartial, setPayPartial] = useState(false);
  const [amountPaid, setAmountPaid] = useState(0);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sale, setSale] = useState<Sale | null>(null);
  const quickPreference = useSyncExternalStore(subscribeQuickMode, readQuickMode, () => false);
  const quickMode = quickSaleEnabled && quickPreference;
  /** Bán nhanh: đơn vừa thu, hiện gọn ở đầu giỏ thay cho màn hóa đơn. */
  const [lastSale, setLastSale] = useState<{ orderId: string; code: string; total: number; change: number } | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [exchange, setExchange] = useState<ExchangeDraft | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [saveOrderOpen, setSaveOrderOpen] = useState(false);
  /** Đang lập hóa đơn từ đơn đặt hàng. */
  const [fromOrder, setFromOrder] = useState<{ id: string; code: string; deposit: number; restock: Record<string, number> } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const customerRef = useRef<HTMLInputElement>(null);

  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const product of products) if (product.categoryId && product.categoryName) map.set(product.categoryId, product.categoryName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  }, [products]);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter((product) => (!category || product.categoryId === category) && (!term || product.name.toLowerCase().includes(term) || product.sku.toLowerCase().includes(term) || product.barcode?.toLowerCase() === term));
  }, [category, products, query]);
  const customer = customers.find((item) => item.id === customerId) || null;
  const customerResults = useMemo(() => {
    const term = customerQuery.trim().toLowerCase();
    if (!term) return customers.slice(0, 8);
    return customers.filter((item) => item.name.toLowerCase().includes(term) || (item.phone || "").includes(term)).slice(0, 8);
  }, [customerQuery, customers]);

  const usableBooks = priceBooks.filter((book) => !book.customerGroupId || book.customerGroupId === customer?.groupId);
  const priceBook = usableBooks.find((book) => book.id === priceBookId) || null;
  const basePrice = (product: Product) => priceBook?.prices[product.id] ?? product.price;
  const unitOf = (product: Product, unitId: string | null) => (unitId ? product.units.find((unit) => unit.id === unitId) || null : null);
  const priceOf = (product: Product, unitId: string | null) => unitOf(product, unitId)?.price ?? basePrice(product);
  const lines = cart
    .map((line) => {
      const product = productById.get(line.productId);
      if (!product) return null;
      const unit = unitOf(product, line.unitId);
      return { ...line, key: lineKey(line), product, unitName: unit?.name || product.unit, conversion: unit?.conversion || 1, price: (line.fixedPrice ?? priceOf(product, line.unitId)) + line.extra };
    })
    .filter((line): line is NonNullable<typeof line> => Boolean(line));
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const rawSubtotal = lines.reduce((sum, line) => sum + Math.round(line.price * line.quantity), 0);
  const promotionPayload = JSON.stringify({ items: cart.map(({ productId, unitId, quantity, optionIds }) => ({ productId, unitId, quantity, optionIds })), customerId, priceBookId: priceBook?.id || null, customerOrderId: fromOrder?.id ?? null, promotionIds, voucherCode });
  const previewCurrent = promotionPayload === previewPayload;
  const promotionSaving = previewCurrent ? (promotionPreview?.invoiceDiscount ?? 0) : 0;
  const subtotal = rawSubtotal - (previewCurrent ? promotionPreview?.itemDiscount ?? 0 : 0);
  const receivePromotionPreview = useCallback((preview: PromotionPreview | null, message: string) => { setPromotionPreview(preview); setPromotionError(message); setPreviewPayload(promotionPayload); }, [promotionPayload]);
  const groupDiscount = groupDiscountOn && customer?.groupDiscount ? Math.round((subtotal * customer.groupDiscount) / 100) : 0;
  const appliedDiscount = Math.min(Math.max(0, groupDiscountOn ? groupDiscount : discount), subtotal - promotionSaving);
  const canUsePoints = loyalty.enabled && !!customer && customer.points > 0;
  const maxPoints = canUsePoints ? Math.min(customer!.points, Math.floor((subtotal - promotionSaving - appliedDiscount) / loyalty.pointValue)) : 0;
  const pointsUsed = Math.min(pointsToUse, maxPoints);
  const pointsDiscount = pointsUsed * loyalty.pointValue;
  const feeLines = surcharges.filter((item) => surchargeIds.includes(item.id)).map((item) => ({ ...item, amount: surchargeAmount(item, subtotal - promotionSaving - appliedDiscount - pointsDiscount) })).filter((item) => item.amount > 0);
  const otherFees = lines.length ? feeLines.reduce((sum, item) => sum + item.amount, 0) : 0;
  const total = subtotal - promotionSaving - appliedDiscount - pointsDiscount + otherFees + (delivery?.feePayer === "CUSTOMER" ? delivery.shippingFee : 0);
  /** Đổi hàng: tiền hàng trả trừ vào hóa đơn mới; phần dư trả lại khách. */
  const exchangeCredit = exchange ? Math.min(exchange.refund, total) : 0;
  const exchangeBack = exchange ? exchange.refund - exchangeCredit : 0;
  const orderCredit = fromOrder ? Math.min(fromOrder.deposit, total) : 0;
  const depositBack = fromOrder ? fromOrder.deposit - orderCredit : 0;
  const due = total - exchangeCredit - orderCredit;
  const split = splitOn ? splitSummary(parts, due) : null;
  const payNow = split ? Math.min(split.sum, due) : payPartial && (customer || delivery) ? Math.min(Math.max(0, amountPaid), due) : due;
  const cashPay = !split && method === "CASH";
  const received = cashPay ? cashReceived ?? payNow : payNow;
  const change = cashPay ? Math.max(0, received - payNow) : 0;
  const shortCash = (cashPay && received < payNow) || Boolean(split?.error);

  /** Base-unit quantity of a product in the cart, optionally ignoring one line. */
  function baseInCart(productId: string, cartLines: CartLine[], skipKey?: string) {
    return cartLines.reduce((sum, line) => {
      if (line.productId !== productId || lineKey(line) === skipKey) return sum;
      const product = productById.get(productId);
      return sum + line.quantity * ((product && unitOf(product, line.unitId)?.conversion) || 1);
    }, 0);
  }

  /** amount: hàng cân là số gram (từ tem cân, mặc định 1 kg), hàng thường là số lượng (mặc định 1). */
  function addProduct(product: Product, unitId: string | null = null, picked: { optionIds: string[]; label: string; extra: number } | null = null, amount: number | null = null) {
    setError("");
    if (product.soldOut) return setError(`${product.name} đang hết món.`);
    if (dishOptionsEnabled && !picked && product.optionGroups.length) return setPicking(product);
    const optionIds = [...(picked?.optionIds || [])].sort();
    const key = lineKey({ productId: product.id, unitId, optionIds });
    const existing = cart.find((line) => lineKey(line) === key);
    const conversion = unitOf(product, unitId)?.conversion || 1;
    const step = amount ?? (product.soldByWeight ? 1000 : 1);
    if (baseInCart(product.id, cart) + step * conversion > product.available) {
      setError(`${product.name} chỉ còn ${availableText(product)} khả dụng.`);
      return;
    }
    setCart(existing ? cart.map((line) => (lineKey(line) === key ? { ...line, quantity: line.quantity + step } : line)) : [...cart, { productId: product.id, unitId, quantity: step, optionIds, optionLabel: picked?.label || "", extra: picked?.extra || 0 }]);
    if (quickMode) searchRef.current?.focus();
  }

  function setQuantity(key: string, quantity: number) {
    const line = cart.find((item) => lineKey(item) === key);
    const product = line && productById.get(line.productId);
    if (!line || !product) return;
    if (quantity <= 0) return setCart((current) => current.filter((item) => lineKey(item) !== key));
    const conversion = unitOf(product, line.unitId)?.conversion || 1;
    const max = Math.floor((product.available - baseInCart(product.id, cart, key)) / conversion);
    if (quantity > max) setError(`${product.name} chỉ còn ${availableText(product)} khả dụng.`);
    const clamped = Math.max(0, Math.min(quantity, max));
    setCart((current) => (clamped ? current.map((item) => (lineKey(item) === key ? { ...item, quantity: clamped } : item)) : current.filter((item) => lineKey(item) !== key)));
  }

  function changeUnit(key: string, unitId: string | null) {
    const line = cart.find((item) => lineKey(item) === key);
    if (!line) return;
    const nextKey = lineKey({ productId: line.productId, unitId, optionIds: line.optionIds });
    if (cart.some((item) => lineKey(item) === nextKey)) return setError("Đơn vị này đã có trong đơn. Hãy tăng số lượng ở dòng đó.");
    const product = productById.get(line.productId);
    const conversion = (product && unitOf(product, unitId)?.conversion) || 1;
    if (product && baseInCart(product.id, cart, key) + line.quantity * conversion > product.available) return setError(`${product.name} chỉ còn ${product.available} ${product.unit} khả dụng.`);
    setError("");
    setCart(cart.map((item) => (lineKey(item) === key ? { ...item, unitId } : item)));
  }

  function chooseCustomer(next: Customer | null) {
    setCustomerId(next?.id || null);
    const groupBook = next?.groupId ? priceBooks.find((book) => book.customerGroupId === next.groupId) : null;
    if (groupBook) setPriceBookId(groupBook.id);
    else if (priceBook?.customerGroupId) setPriceBookId("");
  }

  function chooseMethod(next: PaymentMethod) {
    setMethod(next);
    if (next === "TRANSFER" && !reference) setReference(transferReference());
  }

  /** Hàng trả đã/ sẽ nhập lại kho: cộng vào số khả dụng ở quầy (sign = -1 khi hủy đổi hàng). */
  function restockLocal(restock: Record<string, number>, sign = 1) {
    setProducts((current) => current.map((product) => (restock[product.id] ? { ...product, available: product.available + sign * restock[product.id] } : product)));
  }

  function startExchange(draft: ExchangeDraft) {
    setReturnOpen(false);
    setExchange(draft);
    restockLocal(draft.restock);
    if (draft.customerId && customers.some((item) => item.id === draft.customerId)) chooseCustomer(customers.find((item) => item.id === draft.customerId) || null);
    setError("");
    searchRef.current?.focus();
  }

  function loadCustomerOrder(order: OpenCustomerOrder) {
    setOrdersOpen(false);
    if (exchange) cancelExchange();
    if (fromOrder) restockLocal(fromOrder.restock, -1);
    const missing = order.items.find((item) => !productById.has(item.productId));
    if (missing) return setError(`${missing.name} không còn bán ở quầy, chưa lập hóa đơn được.`);
    // Hàng đang giữ cho đơn được trả lại để bán khi lập hóa đơn.
    const restock: Record<string, number> = {};
    for (const item of order.items) if (item.reserved) restock[item.productId] = (restock[item.productId] || 0) + item.reserved;
    restockLocal(restock);
    setCart(order.items.map((item) => ({ productId: item.productId, unitId: item.unitId, quantity: item.quantity, optionIds: [], optionLabel: "", extra: 0, fixedPrice: item.price })));
    setCustomerId(order.customerId);
    setPriceBookId(order.priceBookId || "");
    setGroupDiscountOn(false);
    setDiscount(order.discount);
    setSurchargeIds([]);
    setFromOrder({ id: order.id, code: order.code, deposit: order.deposit, restock });
    setError("");
  }

  function cancelFromOrder() {
    if (fromOrder) restockLocal(fromOrder.restock, -1);
    setFromOrder(null);
    setCart([]);
    setDiscount(0);
    setPromotionIds([]); setVoucherCode(""); setPromotionPreview(null);
  }

  function cancelExchange() {
    if (exchange) restockLocal(exchange.restock, -1);
    setExchange(null);
  }

  function resetSale() {
    setDelivery(null);
    setPromotionIds([]);
    setVoucherCode("");
    setPromotionPreview(null);
    setPromotionError("");
    setPreviewPayload("");
    setExchange(null);
    setFromOrder(null);
    setCart([]);
    setCustomerId(null);
    setPriceBookId("");
    setCustomerQuery("");
    setDiscount(0);
    setSurchargeIds(surcharges.filter((item) => item.autoApply).map((item) => item.id));
    setGroupDiscountOn(false);
    setPointsToUse(0);
    setMethod("CASH");
    setCashReceived(null);
    setSplitOn(false);
    setParts(EMPTY_SPLIT);
    setPayPartial(false);
    setAmountPaid(0);
    setReference("");
    setNote("");
    setError("");
    setSale(null);
    searchRef.current?.focus();
  }

  async function checkout() {
    if (submitting || !lines.length || shortCash) return;
    if ((promotionIds.length || voucherCode) && (!previewCurrent || promotionError)) return setError(promotionError || "Đang tính lại khuyến mại, vui lòng chờ.");
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/admin/pos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: lines.map((line) => ({ productId: line.productId, unitId: line.unitId, quantity: line.quantity, optionIds: line.optionIds })),
          priceBookId: priceBook?.id || null,
          customerId,
          discount: appliedDiscount,
          promotionIds, voucherCode,
          pointsUsed,
          surchargeIds,
          paymentMethod: split ? split.splits[0].method : method,
          amountPaid: payNow,
          delivery,
          cashReceived: cashPay ? received : null,
          splits: split?.splits ?? null,
          reference: split ? (split.splits.some((part) => part.method === "TRANSFER") ? reference || null : null) : method === "TRANSFER" ? reference || null : null,
          note: note.trim() || null,
          exchange: exchange?.payload ?? null,
          customerOrderId: fromOrder?.id ?? null,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { sale?: Sale; exchanged?: Sale["exchanged"]; error?: string };
      if (!response.ok || !data.sale) {
        setError(data.error || "Không thể tạo đơn, vui lòng thử lại.");
        return;
      }
      const sold = new Map<string, number>();
      for (const line of data.sale.items) sold.set(line.productId, (sold.get(line.productId) || 0) + line.baseQuantity);
      setProducts((current) => current.map((product) => (sold.has(product.id) ? { ...product, available: product.available - sold.get(product.id)! } : product)));
      if (quickMode) {
        setLastSale({ orderId: data.sale.orderId, code: data.sale.orderCode, total: data.sale.total, change });
        resetSale();
      } else {
        setSale({ ...data.sale, exchanged: data.exchanged ?? null });
      }
      const soldTo = data.sale;
      if (customerId && soldTo.customerPoints != null) setCustomers((current) => current.map((item) => (item.id === customerId ? { ...item, points: soldTo.customerPoints! } : item)));
    } catch {
      setError("Mất kết nối, đơn chưa được tạo. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  // Mở từ màn Đặt hàng (/admin/pos?order=...): nạp đơn đặt vào giỏ để lập hóa đơn.
  const loadedOrder = useRef(false);
  useEffect(() => {
    if (!customerOrdersEnabled || !initialOrderId || loadedOrder.current) return;
    loadedOrder.current = true;
    fetch(`/api/admin/customer-orders?id=${encodeURIComponent(initialOrderId)}`)
      .then((response) => response.json())
      .then((data: { orders?: OpenCustomerOrder[] }) => {
        if (data.orders?.[0]) loadCustomerOrder(data.orders[0]);
        else setError("Đơn đặt hàng không còn mở.");
      })
      .catch(() => setError("Không tải được đơn đặt hàng."));
  });

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "F3") { event.preventDefault(); searchRef.current?.focus(); }
      if (event.key === "F4") { event.preventDefault(); setCustomerOpen(true); customerRef.current?.focus(); }
      if (event.key === "F6" && !sale) { event.preventDefault(); setReturnOpen(true); }
      if (customerOrdersEnabled && event.key === "F7" && !sale) { event.preventDefault(); setOrdersOpen(true); }
      if (event.key === "F9") { event.preventDefault(); if (sale) resetSale(); else void checkout(); }
      if (event.key === "Escape" && sale) resetSale();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onSearchEnter() {
    // "3*mã": thêm 3 cái (không áp dụng cho hàng cân).
    const parsed = parseQuantityPrefix(query);
    const count = parsed.count;
    const term = parsed.term.toLowerCase();
    if (!term || count < 1) return;
    const amountFor = (product: Product) => (product.soldByWeight || count === 1 ? null : count);
    const exact = products.find((product) => product.barcode?.toLowerCase() === term) || products.find((product) => product.sku.toLowerCase() === term);
    const scale = exact ? null : parseScaleBarcode(term);
    const weighed = scale && products.find((product) => product.soldByWeight && product.scaleCode === scale.scaleCode);
    if (scale && weighed) {
      addProduct(weighed, null, null, scale.grams);
      setQuery("");
      return;
    }
    const byUnit = exact ? null : products.find((product) => product.units.some((unit) => unit.sku?.toLowerCase() === term));
    if (byUnit) {
      addProduct(byUnit, byUnit.units.find((unit) => unit.sku?.toLowerCase() === term)!.id, null, amountFor(byUnit));
      setQuery("");
      return;
    }
    const target = exact || results[0];
    if (target) {
      addProduct(target, null, null, amountFor(target));
      setQuery("");
    }
  }

  const quickCash = [...new Set([payNow, Math.ceil(payNow / 10000) * 10000, Math.ceil(payNow / 50000) * 50000, Math.ceil(payNow / 100000) * 100000, 200000, 500000].filter((value) => value >= payNow && value > 0))].sort((a, b) => a - b).slice(0, 5);

  return (
    <main className="min-h-screen bg-slate-100 p-3 text-slate-950 lg:p-4">
      <div className="grid grid-cols-1 gap-3 lg:h-[calc(100vh-2rem)] lg:grid-cols-[minmax(0,1fr)_26rem]">
        <section className="flex min-h-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-2 text-lg font-semibold">Thu ngân</h1>
            <label className="relative min-w-64 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input ref={searchRef} autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onSearchEnter(); } }} placeholder="Tìm hàng theo tên hoặc mã, quét mã vạch, 3*mã để thêm 3 cái (F3)" className={`${fieldClass} pl-9`} aria-label="Tìm kiếm hàng hóa" />
            </label>
              {customerOrdersEnabled ? <button type="button" onClick={() => setOrdersOpen(true)} className="flex h-10 items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><ClipboardList className="size-4" />Đơn đặt (F7)</button> : null}
            <button type="button" onClick={() => setReturnOpen(true)} className="flex h-10 items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><ArrowLeftRight className="size-4" />Đổi trả (F6)</button>
            {quickSaleEnabled ? (
              <button type="button" aria-pressed={quickMode} onClick={() => { setQuickMode(!quickMode); searchRef.current?.focus(); }} className={`flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-semibold ${quickMode ? "border-teal-600 bg-teal-600 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                Bán nhanh{quickMode ? ": bật" : ""}
              </button>
            ) : null}
            <ShiftControl refreshKey={sale?.orderId || lastSale?.orderId || ""} />
            {usableBooks.length ? (
              <select value={priceBook?.id || ""} onChange={(event) => setPriceBookId(event.target.value)} className={`${fieldClass} w-auto min-w-44`} aria-label="Bảng giá">
                <option value="">Bảng giá chung</option>
                {usableBooks.map((book) => <option key={book.id} value={book.id}>{book.name}</option>)}
              </select>
            ) : null}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <CategoryChip active={!category} onClick={() => setCategory("")}>Tất cả</CategoryChip>
            {categories.map(([id, name]) => <CategoryChip key={id} active={category === id} onClick={() => setCategory(id)}>{name}</CategoryChip>)}
          </div>
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {results.map((product) => {
              const out = product.available <= 0 || product.soldOut;
              return (
                <button key={product.id} type="button" disabled={out} onClick={() => addProduct(product)} className="grid gap-1 rounded-lg border border-slate-200 p-2 text-left transition hover:border-teal-400 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
                  <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element -- product thumbnails are arbitrary URLs */}
                    {product.thumbnail ? <img src={product.thumbnail} alt="" className="size-full object-cover" /> : <ShoppingBag className="size-7 text-slate-300" />}
                  </div>
                  <span className="line-clamp-2 text-sm font-medium leading-5">{product.name}</span>
                  <span className="flex items-baseline justify-between gap-2 text-xs">
                    <strong className="text-sm text-teal-700">{product.soldByWeight ? `${money(perKg(basePrice(product)))}/kg` : money(basePrice(product))}</strong>
                    <span className={out ? "font-semibold text-red-600" : "text-slate-500"}>{product.soldOut ? "Hết món" : out ? "Hết hàng" : product.available >= 999_999 ? "Dịch vụ" : `Tồn ${product.available} ${product.unit}`}</span>
                  </span>
                </button>
              );
            })}
            {!results.length ? <p className="col-span-full py-10 text-center text-sm text-slate-500">Không tìm thấy hàng hóa phù hợp.</p> : null}
          </div>
        </section>

        <section className="flex min-h-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="relative border-b border-slate-100 p-3">
            {customer ? (
              <div className="flex items-center justify-between gap-2 rounded-md bg-teal-50 px-3 py-2 text-sm">
                <span className="flex flex-wrap items-center gap-2"><User className="size-4 text-teal-700" /><strong>{customer.name}</strong>{customer.phone ? <span className="text-slate-500">{customer.phone}</span> : null}{customer.groupName ? <span className="rounded-full bg-white px-2 text-xs text-teal-800">{customer.groupName}</span> : null}{loyalty.enabled ? <span className="text-xs text-slate-600">{customer.points} điểm</span> : null}{customer.birthdayToday ? <span className="flex items-center gap-1 text-xs font-semibold text-amber-700"><Cake className="size-3.5" />Sinh nhật hôm nay</span> : null}</span>
                <button type="button" onClick={() => { chooseCustomer(null); setPayPartial(false); setGroupDiscountOn(false); setPointsToUse(0); }} aria-label="Bỏ chọn khách hàng" className="rounded p-1 hover:bg-teal-100"><X className="size-4" /></button>
              </div>
            ) : (
              <label className="relative block">
                <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input ref={customerRef} value={customerQuery} onFocus={() => setCustomerOpen(true)} onBlur={() => setTimeout(() => setCustomerOpen(false), 150)} onChange={(event) => { setCustomerQuery(event.target.value); setCustomerOpen(true); }} placeholder="Tìm khách hàng theo tên, SĐT (F4)" className={`${fieldClass} pl-9`} aria-label="Tìm khách hàng" />
              </label>
            )}
            {customerOpen && !customer ? (
              <ul className="absolute inset-x-3 top-14 z-20 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
                {customerResults.map((item) => <li key={item.id}><button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { chooseCustomer(item); setCustomerOpen(false); setCustomerQuery(""); setPointsToUse(0); setGroupDiscountOn(item.groupDiscount > 0); }} className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"><span>{item.name}</span><span className="text-slate-500">{item.phone || ""}</span></button></li>)}
                {!customerResults.length ? <li className="px-3 py-2 text-slate-500">Không tìm thấy khách hàng. Đơn sẽ bán cho khách lẻ.</li> : null}
              </ul>
            ) : null}
          </div>

          {quickMode && lastSale ? (
            <div role="status" className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm">
              <span>Đã thu đơn <strong>{lastSale.code}</strong>: {money(lastSale.total)}{lastSale.change ? <> · Trả lại <strong>{money(lastSale.change)}</strong></> : null}</span>
              <button type="button" onClick={() => window.open(printHref("ORDER", lastSale.orderId), "_blank", "noopener")} className="flex items-center gap-1 font-semibold text-teal-700 hover:underline"><Printer className="size-4" />In hóa đơn</button>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {lines.length ? (
              <ul className="divide-y divide-slate-100">
                {lines.map((line, index) => (
                  <li key={line.key} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-sm">
                    <span className="text-xs text-slate-400">{index + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{line.product.name}</span>
                      {line.optionLabel ? <span className="block truncate text-xs text-blue-700">{line.optionLabel}</span> : null}
                      <span className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
                        {line.product.sku} · {line.product.soldByWeight ? `${money(perKg(line.price))}/kg` : money(line.price)}
                        {line.product.units.length ? (
                          <select value={line.unitId || ""} onChange={(event) => changeUnit(line.key, event.target.value || null)} className="h-6 rounded border border-slate-200 bg-white px-1 text-xs" aria-label={`Đơn vị ${line.product.name}`}>
                            <option value="">{line.product.unit}</option>
                            {line.product.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.conversion})</option>)}
                          </select>
                        ) : <span>/ {line.unitName}</span>}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      {line.product.soldByWeight ? (
                        <label className="flex items-center gap-1 text-xs text-slate-500">
                          <input key={`${line.key}:${line.quantity}`} defaultValue={String(line.quantity / 1000).replace(".", ",")} onBlur={(event) => { const grams = kgTextToGrams(event.target.value); if (grams !== null) setQuantity(line.key, grams); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} inputMode="decimal" className="h-7 w-16 rounded border border-slate-200 text-center text-sm text-slate-900" aria-label={`Khối lượng kg ${line.product.name}`} />
                          kg
                        </label>
                      ) : (
                        <>
                          <button type="button" onClick={() => setQuantity(line.key, line.quantity - 1)} className="grid size-7 place-items-center rounded border border-slate-200 hover:bg-slate-50" aria-label={`Giảm ${line.product.name}`}><Minus className="size-3" /></button>
                          <input value={line.quantity} onChange={(event) => setQuantity(line.key, Number(event.target.value.replace(/\D/g, "")) || 0)} inputMode="numeric" className="h-7 w-11 rounded border border-slate-200 text-center text-sm" aria-label={`Số lượng ${line.product.name}`} />
                          <button type="button" onClick={() => setQuantity(line.key, line.quantity + 1)} className="grid size-7 place-items-center rounded border border-slate-200 hover:bg-slate-50" aria-label={`Tăng ${line.product.name}`}><Plus className="size-3" /></button>
                        </>
                      )}
                      <strong className="w-20 text-right">{money(Math.round(line.price * line.quantity))}</strong>
                      <button type="button" onClick={() => setQuantity(line.key, 0)} className="grid size-7 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Xóa ${line.product.name}`}><Trash2 className="size-4" /></button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="grid h-full place-items-center p-6 text-center text-sm text-slate-500"><div><ShoppingBag className="mx-auto mb-2 size-10 text-slate-300" />Chưa có hàng trong đơn.<br />Chọn hàng bên trái hoặc quét mã vạch.</div></div>
            )}
          </div>

          <div className="grid gap-2 border-t border-slate-100 p-3 text-sm">
            <Row label={`Tổng tiền hàng (${itemCount})`} value={money(subtotal)} />
            <PromotionPicker payload={promotionPayload} selected={promotionIds} voucherCode={voucherCode} onSelect={setPromotionIds} onVoucher={setVoucherCode} onPreview={receivePromotionPreview} />
            {previewCurrent && promotionPreview?.orderPromotions.map(p => <Row key={p.promotionId} label={p.name} value={`${money(p.amount)} \u0111`} />)}
            {previewCurrent && promotionPreview?.gifts.map(g => <Row key={`${g.productId}:${g.note}`} label={`${g.note} · ${productById.get(g.productId)?.name ?? "Quà tặng"}`} value={`${g.quantity} × 0 đ`} />)}
            <label className="flex items-center justify-between gap-2"><span>Giảm giá{groupDiscountOn && customer?.groupDiscount ? <span className="ml-1 text-xs text-teal-700">(nhóm {customer.groupName} {customer.groupDiscount}%)</span> : null}</span><input value={(groupDiscountOn ? groupDiscount : discount) || ""} onChange={(event) => { setGroupDiscountOn(false); setDiscount(Number(event.target.value.replace(/\D/g, "")) || 0); }} inputMode="numeric" placeholder="0" className="h-8 w-32 rounded border border-slate-200 px-2 text-right" aria-label="Giảm giá" /></label>
            {canUsePoints ? (
              <label className="flex items-center justify-between gap-2"><span>Dùng điểm <span className="text-xs text-slate-500">(có {customer!.points}, tối đa {maxPoints})</span></span><input value={pointsToUse || ""} onChange={(event) => setPointsToUse(Math.min(maxPoints, Number(event.target.value.replace(/\D/g, "")) || 0))} inputMode="numeric" placeholder="0" className="h-8 w-32 rounded border border-slate-200 px-2 text-right" aria-label="Dùng điểm" /></label>
            ) : null}
            {pointsDiscount ? <Row label={`Trừ tiền từ ${pointsUsed} điểm`} value={`-${money(pointsDiscount)}`} /> : null}
            {surcharges.length ? (
              <div className="grid gap-1">
                <span className="text-slate-600">Thu khác</span>
                {surcharges.map((item) => {
                  const fee = feeLines.find((line) => line.id === item.id);
                  return (
                    <label key={item.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2"><input type="checkbox" checked={surchargeIds.includes(item.id)} onChange={(event) => setSurchargeIds((current) => (event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id)))} />{item.name}{item.kind === "PERCENT" ? ` ${item.value}%` : ""}</span>
                      <span>{fee && lines.length ? `+${money(fee.amount)}` : ""}</span>
                    </label>
                  );
                })}
              </div>
            ) : null}
            {exchange ? (
              <div className="grid gap-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold">Đổi hàng từ HĐ {exchange.orderCode}</span><button type="button" onClick={cancelExchange} className="font-semibold underline">Hủy đổi</button></div>
                <Row label="Tổng hóa đơn mới" value={money(total)} />
                <Row label="Trừ tiền hàng trả" value={`-${money(exchangeCredit)}`} />
                {exchangeBack ? <Row label="Trả lại khách" value={money(exchangeBack)} strong /> : null}
              </div>
            ) : null}
            {fromOrder ? (
              <div className="grid gap-1 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold">Lập hóa đơn từ đơn đặt {fromOrder.code}</span><button type="button" onClick={cancelFromOrder} className="font-semibold underline">Bỏ</button></div>
                {fromOrder.deposit ? <Row label="Trừ tiền cọc" value={`-${money(orderCredit)}`} /> : <span>Đơn chưa cọc.</span>}
                {depositBack ? <Row label="Hoàn cọc dư cho khách" value={money(depositBack)} strong /> : null}
              </div>
            ) : null}
            <label className="flex gap-2"><input type="checkbox" checked={!!delivery} onChange={e => { setDelivery(e.target.checked ? { partnerId: deliveryPartners[0]?.id || null, carrier: "", shippingFee: 0, feePayer: "SHOP", receiverName: customer?.name || "", receiverPhone: customer?.phone || "", receiverAddress: "" } : null); setPayPartial(e.target.checked); setAmountPaid(0); }} />Giao hàng</label>
            {delivery && <><DeliveryFields value={delivery} onChange={setDelivery} partners={deliveryPartners} /><Row label="Phí ship khách trả" value={money(delivery.feePayer === "CUSTOMER" ? delivery.shippingFee : 0)} /><Row label="COD" value={money(due - payNow)} /></>}
            <Row label="Khách cần trả" value={money(due)} strong />
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={splitOn} onChange={(event) => { setSplitOn(event.target.checked); setPayPartial(false); setAmountPaid(0); if (event.target.checked && !reference) setReference(transferReference()); }} className="size-4 accent-teal-700" />Chia thanh toán (nhiều hình thức)</label>
            {split ? <SplitPaymentFields parts={parts} onChange={setParts} due={due} inputClass="h-8 rounded border border-slate-200 px-2 text-sm" shortLabel={delivery ? "thu COD" : "ghi nợ"} /> : null}
            {split ? (() => { const transfer = split.splits.find((part) => part.method === "TRANSFER")?.amount || 0; return transfer && hasBankInfo(bank) ? <VietQrBox bank={bank} amount={transfer} orderCode={reference} /> : null; })() : null}
            {split ? null : <div className="grid grid-cols-3 gap-1">
              {methods.map((item) => { const Icon = item.icon; return <button key={item.value} type="button" onClick={() => chooseMethod(item.value)} aria-pressed={method === item.value} className={`flex items-center justify-center gap-1 rounded-md border px-2 py-2 text-xs font-semibold ${method === item.value ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 hover:bg-slate-50"}`}><Icon className="size-4" />{item.label}</button>; })}
            </div>}
            {!split && (customer || delivery) ? (
              <label className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2"><input type="checkbox" checked={payPartial} onChange={(event) => { setPayPartial(event.target.checked); setAmountPaid(0); }} className="size-4 accent-teal-700" />{delivery ? "Thu COD phần còn lại" : "Ghi nợ phần còn lại"}</span>
                {payPartial ? <input value={amountPaid || ""} onChange={(event) => setAmountPaid(Number(event.target.value.replace(/\D/g, "")) || 0)} inputMode="numeric" placeholder="Khách trả" className="h-8 w-32 rounded border border-slate-200 px-2 text-right text-sm" aria-label="Khách trả trước" /> : null}
              </label>
            ) : null}
            {payPartial && customer && !delivery ? <Row label="Ghi nợ" value={money(due - payNow)} /> : null}
            {cashPay && payNow > 0 ? (
              <>
                <label className="flex items-center justify-between gap-2"><span>Khách đưa</span><input value={cashReceived ?? ""} onChange={(event) => setCashReceived(event.target.value ? Number(event.target.value.replace(/\D/g, "")) : null)} inputMode="numeric" placeholder={money(payNow)} className="h-8 w-32 rounded border border-slate-200 px-2 text-right" aria-label="Tiền khách đưa" /></label>
                <div className="flex flex-wrap justify-end gap-1">{quickCash.map((value) => <button key={value} type="button" onClick={() => setCashReceived(value)} className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">{money(value)}</button>)}</div>
                <Row label="Tiền thừa trả khách" value={money(change)} />
              </>
            ) : null}
            {!split && method === "TRANSFER" && payNow > 0 ? (hasBankInfo(bank) ? <VietQrBox bank={bank} amount={payNow} orderCode={reference} /> : <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Chưa thiết lập tài khoản nhận tiền. Vào <a href="/admin/settings?tab=payment" className="font-semibold underline">Thiết lập &gt; Thanh toán mã QR</a> để hiện mã VietQR.</p>) : null}
            <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ghi chú đơn hàng" className="h-8 rounded border border-slate-200 px-2" aria-label="Ghi chú đơn hàng" />
            {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p> : null}
            {customerOrdersEnabled && !exchange && !fromOrder ? <button type="button" onClick={() => setSaveOrderOpen(true)} disabled={!lines.length || submitting} className="h-10 rounded-md border border-teal-600 text-sm font-semibold text-teal-700 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"><ClipboardList className="mr-2 inline size-4" />Đặt hàng (giữ hàng, nhận cọc)</button> : null}
            <button type="button" onClick={() => void checkout()} disabled={!lines.length || submitting || shortCash || ((promotionIds.length > 0 || !!voucherCode) && (!previewCurrent || !!promotionError))} className="mt-1 h-12 rounded-md bg-gradient-to-r from-teal-700 via-cyan-600 to-teal-400 text-base font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? "Đang tạo đơn..." : exchange ? `Đổi hàng (F9) · ${exchangeBack ? `trả khách ${money(exchangeBack)}` : money(payNow)}` : `Thanh toán (F9) · ${money(payNow)}`}
            </button>
          </div>
        </section>
      </div>

      {customerOrdersEnabled && ordersOpen ? <OpenOrdersModal onClose={() => setOrdersOpen(false)} onPick={loadCustomerOrder} /> : null}
      {customerOrdersEnabled && saveOrderOpen ? <SaveOrderModal customerName={customer?.name ?? null} total={total} payload={{ items: lines.map((line) => ({ productId: line.productId, unitId: line.unitId, quantity: line.quantity })), customerId, priceBookId: priceBook?.id || null, discount: appliedDiscount }} onClose={() => setSaveOrderOpen(false)} onSaved={() => { const held: Record<string, number> = {}; for (const line of lines) held[line.productId] = (held[line.productId] || 0) + line.quantity * line.conversion; restockLocal(held, -1); setSaveOrderOpen(false); resetSale(); }} /> : null}
      {returnOpen ? <CounterReturnModal canOverride={canOverrideReturns} onClose={() => setReturnOpen(false)} onExchange={startExchange} onReturned={(restock) => restockLocal(restock)} /> : null}
      {sale ? <Receipt sale={sale} store={store} cashier={cashier} onNew={resetSale} /> : null}
      {dishOptionsEnabled && picking ? <DishOptionPicker productName={picking.name} basePrice={basePrice(picking)} groups={picking.optionGroups} withNote={false} onClose={() => setPicking(null)} onConfirm={(picked) => { const product = picking; setPicking(null); addProduct(product, null, picked); }} /> : null}
    </main>
  );
}

function Receipt({ sale, store, cashier, onNew }: { sale: Sale; store: { name: string; address: string | null; phone: string | null }; cashier: string; onNew: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4 print:static print:bg-white print:p-0">
      <style>{`@media print { body * { visibility: hidden; } #pos-receipt, #pos-receipt * { visibility: visible; } #pos-receipt { position: absolute; left: 0; top: 0; width: 80mm; box-shadow: none; border: 0; } .pos-no-print { display: none !important; } }`}</style>
      <section id="pos-receipt" className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 text-sm shadow-xl">
        <div className="text-center">
          <h2 className="text-base font-bold uppercase">{store.name}</h2>
          {store.address ? <p className="text-xs text-slate-600">{store.address}</p> : null}
          {store.phone ? <p className="text-xs text-slate-600">ĐT: {store.phone}</p> : null}
          <p className="mt-3 font-semibold">HÓA ĐƠN BÁN HÀNG</p>
          <p className="text-xs text-slate-600">{sale.orderCode} · {new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(sale.createdAt))}</p>
          <p className="text-xs text-slate-600">Thu ngân: {cashier} · Khách: {sale.customerName || "Khách lẻ"}</p>
        </div>
        <table className="mt-3 w-full text-xs">
          <thead><tr className="border-b border-dashed border-slate-300 text-left"><th className="py-1">Hàng</th><th className="py-1 text-right">SL</th><th className="py-1 text-right">Đ.giá</th><th className="py-1 text-right">T.tiền</th></tr></thead>
          <tbody>{sale.items.map((item, index) => <tr key={`${item.sku}-${item.unit}-${index}`}><td className="py-1 pr-1">{item.name}{item.note ? <span className="block text-[11px] text-slate-500">{item.note}</span> : null}</td><td className="py-1 text-right whitespace-nowrap">{item.unit === "g" ? formatGrams(item.quantity) : `${item.quantity} ${item.unit}`}</td><td className="py-1 text-right">{item.unit === "g" ? `${money(perKg(item.price))}/kg` : money(item.price)}</td><td className="py-1 text-right">{money(item.total)}</td></tr>)}</tbody>
        </table>
        <div className="mt-2 grid gap-1 border-t border-dashed border-slate-300 pt-2 text-xs">
          {sale.priceBookName ? <Row label="Bảng giá" value={sale.priceBookName} /> : null}
          <Row label="Tổng tiền hàng" value={money(sale.subtotal)} />
          {sale.promotions?.map(p => <Row key={p.promotionId} label={p.name} value={money(p.amount)} />)}
          {sale.discount - sale.pointsDiscount ? <Row label="Giảm giá" value={`-${money(sale.discount - sale.pointsDiscount)}`} /> : null}
          {sale.pointsDiscount ? <Row label={`Dùng ${sale.pointsUsed} điểm`} value={`-${money(sale.pointsDiscount)}`} /> : null}
          {sale.surcharges.map((item) => <Row key={item.id} label={item.name} value={`+${money(item.amount)}`} />)}
          <Row label="Khách cần trả" value={money(sale.total)} strong />
          {sale.exchanged ? <Row label={`Trừ hàng trả ${sale.exchanged.code} (HĐ ${sale.exchanged.fromOrderCode})`} value={`-${money(sale.exchanged.credit)}`} /> : null}
          {sale.exchanged?.cashOut ? <Row label="Trả lại khách" value={money(sale.exchanged.cashOut)} strong /> : null}
          {sale.fromOrder?.deposit ? <Row label={`Trừ cọc đơn đặt ${sale.fromOrder.code}`} value={`-${money(sale.fromOrder.deposit - sale.fromOrder.excess)}`} /> : null}
          {sale.fromOrder?.excess ? <Row label="Hoàn cọc dư" value={money(sale.fromOrder.excess)} strong /> : null}
          {sale.splits?.length ? sale.splits.map((part) => <Row key={part.method} label={`Đã trả (${SPLIT_METHODS.find(([value]) => value === part.method)?.[1] || part.method})`} value={money(part.amount)} />) : <Row label={`Đã trả (${methodLabel(sale.paymentMethod)})`} value={money(sale.paid)} />}
          {sale.change ? <Row label="Tiền thừa" value={money(sale.change)} /> : null}
          {sale.debt ? <Row label="Ghi nợ" value={money(sale.debt)} /> : null}
          {sale.customerPoints != null && (sale.pointsEarned || sale.pointsUsed) ? <Row label={`Điểm: +${sale.pointsEarned}, còn`} value={String(sale.customerPoints)} /> : null}
        </div>
        <p className="mt-3 text-center text-xs text-slate-500">Cảm ơn quý khách và hẹn gặp lại!</p>
        <div className="pos-no-print mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => window.open(printHref("ORDER", sale.orderId), "_blank", "noopener")} className="flex items-center justify-center gap-2 rounded-md border border-slate-300 py-2 font-semibold hover:bg-slate-50"><Printer className="size-4" />In hóa đơn</button>
          <button type="button" onClick={onNew} autoFocus className="rounded-md bg-teal-700 py-2 font-semibold text-white">Đơn mới (F9)</button>
          <a href={`/admin/orders?search=${encodeURIComponent(sale.orderCode)}`} className="col-span-2 text-center text-xs font-semibold text-teal-700 hover:underline">Xem đơn trong Đơn hàng</a>
        </div>
      </section>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex items-center justify-between gap-2 ${strong ? "text-base font-semibold" : ""}`}><span>{label}</span><span>{value}</span></div>;
}

function CategoryChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${active ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{children}</button>;
}
