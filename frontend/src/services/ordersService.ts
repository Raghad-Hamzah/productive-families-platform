import { ApiClientError, apiClient } from '../api/apiClient';
import type { Product } from '../types/catalog';
import type { Currency, PaginatedResponse } from '../types/common';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export type OrderPaymentMethod = 'cash_on_delivery' | 'bank_transfer';

export type CartItem = {
  id: number;
  product_id: number;
  product_name: string;
  product_image?: string | null;
  store_id: number;
  store_name: string;
  store_username?: string | null;
  currency: Currency;
  unit_price: string;
  effective_price: string;
  has_active_offer?: boolean;
  quantity: number;
  available_quantity: number;
  line_total: string;
  payment_options?: string;
};

export type CartGroup = {
  store_id: number;
  store_name: string;
  store_username?: string | null;
  currency: Currency;
  subtotal: string;
  items_count: number;
  payment_options_supported: OrderPaymentMethod[];
  items: CartItem[];
};

export type CartResponse = {
  items: CartItem[];
  total_items_count: number;
  groups: CartGroup[];
};

export type OrderItem = {
  id: number;
  product_id: number;
  product_name: string;
  product_image?: string | null;
  quantity: number;
  unit_price: string;
  line_total: string;
};

export type OrderRecord = {
  id: number;
  order_number: string;
  store_id: number;
  store_name: string;
  store_username?: string | null;
  customer_id?: number;
  customer_name?: string;
  customer_email?: string;
  status: OrderStatus;
  currency: Currency;
  total_amount: string;
  payment_method: OrderPaymentMethod;
  payment_reference?: string | null;
  payment_receipt?: string | null;
  recipient_name?: string;
  phone?: string;
  address_line?: string;
  governorate_name?: string;
  district_name?: string;
  customer_note?: string | null;
  merchant_note?: string | null;
  items: OrderItem[];
  created_at: string;
  updated_at?: string;
};

export type CheckoutDeliveryAddress = {
  governorate_id?: number;
  district_id: number;
  recipient_name: string;
  phone: string;
  address_line: string;
};

export type CheckoutCartPayload = {
  store_id?: number;
  currency?: Currency;
  delivery_address: CheckoutDeliveryAddress;
  payment_method: OrderPaymentMethod;
  payment_reference?: string;
  payment_receipt?: File | null;
  customer_note?: string;
};

export type DirectOrderPayload = {
  product_id: number;
  quantity: number;
  delivery_address: CheckoutDeliveryAddress;
  payment_method: OrderPaymentMethod;
  payment_reference?: string;
  payment_receipt?: File | null;
  customer_note?: string;
};

export type GuestCartEntry = {
  product_id: number;
  quantity: number;
  product?: Partial<Product>;
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'قيد الانتظار',
  accepted: 'مقبول',
  preparing: 'قيد التحضير',
  ready: 'جاهز للتسليم',
  completed: 'مكتمل',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
};

export const PAYMENT_METHOD_LABELS: Record<OrderPaymentMethod, string> = {
  cash_on_delivery: 'الدفع عند الاستلام',
  bank_transfer: 'التحويل البنكي',
};

const GUEST_CART_STORAGE_KEY = 'nataj_guest_cart_v1';
const GUEST_CART_EVENT = 'nataj:guest-cart-changed';

type RawRecord = Record<string, unknown>;

function toCurrency(value: unknown): Currency {
  return value === 'SAR' ? 'SAR' : 'YER';
}

function toOrderStatus(value: unknown): OrderStatus {
  const valid: readonly OrderStatus[] = [
    'pending',
    'accepted',
    'preparing',
    'ready',
    'completed',
    'rejected',
    'cancelled',
  ];
  return typeof value === 'string' && (valid as readonly string[]).includes(value)
    ? (value as OrderStatus)
    : 'pending';
}

function toPaymentMethods(raw: unknown): OrderPaymentMethod[] {
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (m): m is OrderPaymentMethod =>
        m === 'cash_on_delivery' || m === 'bank_transfer',
    );
    return valid.length > 0 ? valid : ['cash_on_delivery'];
  }
  if (raw === 'both') return ['cash_on_delivery', 'bank_transfer'];
  if (raw === 'bank_transfer') return ['bank_transfer'];
  return ['cash_on_delivery'];
}

function normalizeCartItem(input: unknown): CartItem {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const prod =
    typeof raw.product === 'object' && raw.product !== null
      ? (raw.product as RawRecord)
      : null;

  const qty = Math.max(1, Number(raw.quantity) || 1);
  const effectivePrice = String(
    raw.effective_price ??
      raw.discount_price ??
      raw.unit_price ??
      prod?.price ??
      raw.price ??
      '0',
  );
  const originalPrice = String(
    raw.original_price ??
      prod?.price ??
      raw.unit_price ??
      raw.price ??
      effectivePrice,
  );
  const lineTotal =
    raw.subtotal !== undefined && raw.subtotal !== null
      ? String(raw.subtotal)
      : raw.line_total !== undefined && raw.line_total !== null
        ? String(raw.line_total)
        : String((Number(effectivePrice) || 0) * qty);

  return {
    id: Number(raw.id ?? raw.product_id ?? prod?.id ?? 0),
    product_id: Number(raw.product_id ?? prod?.id ?? raw.id ?? 0),
    product_name: String(
      raw.product_name ?? prod?.name ?? raw.name ?? 'منتج',
    ),
    product_image:
      typeof raw.product_image === 'string'
        ? raw.product_image
        : typeof raw.primary_image === 'string'
          ? raw.primary_image
          : typeof raw.primary_thumbnail === 'string'
            ? raw.primary_thumbnail
            : typeof prod?.primary_thumbnail === 'string'
              ? prod.primary_thumbnail
              : typeof prod?.primary_image === 'string'
                ? prod.primary_image
                : null,
    store_id: Number(raw.store_id ?? prod?.store_id ?? 0),
    store_name: String(raw.store_name ?? prod?.store_name ?? 'متجر'),
    store_username:
      typeof raw.store_username === 'string'
        ? raw.store_username
        : typeof prod?.store_username === 'string'
          ? prod.store_username
          : null,
    currency: toCurrency(raw.currency ?? prod?.currency),
    unit_price: originalPrice,
    effective_price: effectivePrice,
    has_active_offer: Boolean(
      raw.has_active_offer ?? Number(effectivePrice) < Number(originalPrice),
    ),
    quantity: qty,
    available_quantity: Math.max(
      qty,
      Number(raw.available_quantity ?? prod?.quantity ?? 99) || 99,
    ),
    line_total: lineTotal,
    payment_options:
      typeof raw.payment_options === 'string'
        ? raw.payment_options
        : typeof prod?.payment_options === 'string'
          ? prod.payment_options
          : undefined,
  };
}

export function buildCartGroupsFromItems(items: CartItem[]): CartGroup[] {
  const map = new Map<string, CartGroup>();
  for (const item of items) {
    const key = `${item.store_id}:${item.currency}`;
    const existing = map.get(key);
    const lineNum = Number(item.line_total) || (Number(item.effective_price) || 0) * item.quantity;
    if (!existing) {
      map.set(key, {
        store_id: item.store_id,
        store_name: item.store_name,
        store_username: item.store_username,
        currency: item.currency,
        subtotal: String(lineNum),
        items_count: item.quantity,
        payment_options_supported: toPaymentMethods(item.payment_options),
        items: [item],
      });
    } else {
      existing.items.push(item);
      existing.items_count += item.quantity;
      existing.subtotal = String((Number(existing.subtotal) || 0) + lineNum);
    }
  }
  return Array.from(map.values());
}

function normalizeCartResponse(input: unknown): CartResponse {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const items = Array.isArray(raw.items) ? raw.items.map(normalizeCartItem) : [];
  const rawGroups = Array.isArray(raw.groups) ? raw.groups : null;

  const groups: CartGroup[] = rawGroups
    ? rawGroups.map((entry) => {
        const g = (typeof entry === 'object' && entry !== null ? entry : {}) as RawRecord;
        const gItems = Array.isArray(g.items) ? g.items.map(normalizeCartItem) : [];
        const fallbackSubtotal = gItems.reduce(
          (sum, it) => sum + (Number(it.line_total) || 0),
          0,
        );
        return {
          store_id: Number(g.store_id ?? gItems[0]?.store_id ?? 0),
          store_name: String(g.store_name ?? gItems[0]?.store_name ?? 'متجر'),
          store_username:
            typeof g.store_username === 'string'
              ? g.store_username
              : gItems[0]?.store_username ?? null,
          currency: toCurrency(g.currency ?? gItems[0]?.currency),
          subtotal:
            g.subtotal !== undefined && g.subtotal !== null
              ? String(g.subtotal)
              : String(fallbackSubtotal),
          items_count:
            typeof g.items_count === 'number'
              ? g.items_count
              : gItems.reduce((sum, it) => sum + it.quantity, 0),
          payment_options_supported: toPaymentMethods(
            g.payment_options_supported,
          ),
          items: gItems,
        };
      })
    : buildCartGroupsFromItems(items);

  const flatItems =
    items.length > 0 ? items : groups.flatMap((group) => group.items);
  const totalCount =
    typeof raw.total_items_count === 'number'
      ? raw.total_items_count
      : flatItems.reduce((sum, it) => sum + it.quantity, 0);

  return {
    items: flatItems,
    total_items_count: totalCount,
    groups,
  };
}

function normalizeOrder(input: unknown): OrderRecord {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const delivery =
    typeof raw.delivery_address === 'object' && raw.delivery_address !== null
      ? (raw.delivery_address as RawRecord)
      : null;

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: OrderItem[] = rawItems.map((entry, idx) => {
    const it = (typeof entry === 'object' && entry !== null ? entry : {}) as RawRecord;
    const qty = Math.max(1, Number(it.quantity) || 1);
    const unit = String(it.unit_price ?? it.price ?? '0');
    return {
      id: Number(it.id ?? idx + 1),
      product_id: Number(it.product_id ?? it.product ?? 0),
      product_name: String(
        it.product_name_snapshot ?? it.product_name ?? it.name ?? 'منتج',
      ),
      product_image:
        typeof it.product_image === 'string'
          ? it.product_image
          : typeof it.primary_image === 'string'
            ? it.primary_image
            : null,
      quantity: qty,
      unit_price: unit,
      line_total:
        it.subtotal !== undefined && it.subtotal !== null
          ? String(it.subtotal)
          : it.line_total !== undefined && it.line_total !== null
            ? String(it.line_total)
            : String((Number(unit) || 0) * qty),
    };
  });

  return {
    id: Number(raw.id ?? 0),
    order_number: String(raw.order_number ?? `#${raw.id ?? ''}`),
    store_id: Number(raw.store_id ?? raw.store ?? 0),
    store_name: String(raw.store_name ?? 'متجر'),
    store_username:
      typeof raw.store_username === 'string' ? raw.store_username : null,
    customer_id:
      typeof raw.customer_id === 'number'
        ? raw.customer_id
        : typeof raw.user_id === 'number'
          ? raw.user_id
          : undefined,
    customer_name:
      typeof raw.customer_name === 'string'
        ? raw.customer_name
        : typeof raw.recipient_name === 'string'
          ? raw.recipient_name
          : typeof delivery?.recipient_name === 'string'
            ? delivery.recipient_name
            : undefined,
    customer_email:
      typeof raw.customer_email === 'string' ? raw.customer_email : undefined,
    status: toOrderStatus(raw.status),
    currency: toCurrency(raw.currency),
    total_amount: String(raw.total_amount ?? raw.total_price ?? '0'),
    payment_method:
      raw.payment_method === 'bank_transfer'
        ? 'bank_transfer'
        : 'cash_on_delivery',
    payment_reference:
      typeof raw.payment_reference === 'string' ? raw.payment_reference : null,
    payment_receipt:
      typeof raw.payment_receipt === 'string' ? raw.payment_receipt : null,
    recipient_name:
      typeof raw.recipient_name === 'string'
        ? raw.recipient_name
        : typeof delivery?.recipient_name === 'string'
          ? delivery.recipient_name
          : undefined,
    phone:
      typeof raw.phone === 'string'
        ? raw.phone
        : typeof delivery?.phone === 'string'
          ? delivery.phone
          : undefined,
    address_line:
      typeof raw.address_line === 'string'
        ? raw.address_line
        : typeof delivery?.address_line === 'string'
          ? delivery.address_line
          : undefined,
    governorate_name:
      typeof raw.governorate_name === 'string'
        ? raw.governorate_name
        : typeof delivery?.governorate_name === 'string'
          ? delivery.governorate_name
          : undefined,
    district_name:
      typeof raw.district_name === 'string'
        ? raw.district_name
        : typeof delivery?.district_name === 'string'
          ? delivery.district_name
          : undefined,
    customer_note:
      typeof raw.customer_note === 'string' ? raw.customer_note : null,
    merchant_note:
      typeof raw.merchant_note === 'string' ? raw.merchant_note : null,
    items,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

// ============================================================================
// Guest Cart localStorage Helpers
// ============================================================================

function notifyGuestCartChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GUEST_CART_EVENT));
  }
}

export function getGuestCartEventName(): string {
  return GUEST_CART_EVENT;
}

export function getGuestCartEntries(): GuestCartEntry[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as GuestCartEntry[]) : [];
  } catch {
    return [];
  }
}

function saveGuestCartEntries(entries: GuestCartEntry[]) {
  try {
    localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
  notifyGuestCartChanged();
}

export function addGuestCartEntry(product: Product, quantity = 1) {
  const entries = getGuestCartEntries();
  const idx = entries.findIndex((e) => e.product_id === product.id);
  const maxQty = Math.max(1, product.quantity || 99);
  if (idx >= 0) {
    entries[idx] = {
      ...entries[idx],
      quantity: Math.min(maxQty, entries[idx].quantity + quantity),
      product,
    };
  } else {
    entries.push({
      product_id: product.id,
      quantity: Math.min(maxQty, Math.max(1, quantity)),
      product,
    });
  }
  saveGuestCartEntries(entries);
}

export function updateGuestCartEntry(productId: number, quantity: number) {
  const entries = getGuestCartEntries();
  if (quantity <= 0) {
    saveGuestCartEntries(entries.filter((e) => e.product_id !== productId));
    return;
  }
  saveGuestCartEntries(
    entries.map((e) =>
      e.product_id === productId ? { ...e, quantity } : e,
    ),
  );
}

export function removeGuestCartEntry(productId: number) {
  saveGuestCartEntries(
    getGuestCartEntries().filter((e) => e.product_id !== productId),
  );
}

export function clearGuestCartEntries() {
  try {
    localStorage.removeItem(GUEST_CART_STORAGE_KEY);
  } catch {
    // ignore
  }
  notifyGuestCartChanged();
}

export function buildGuestCartResponse(): CartResponse {
  const entries = getGuestCartEntries();
  const items: CartItem[] = entries.map((entry) => {
    const p = entry.product;
    const price = String(p?.price ?? '0');
    return {
      id: entry.product_id,
      product_id: entry.product_id,
      product_name: p?.name ?? `منتج #${entry.product_id}`,
      product_image: p?.primary_thumbnail ?? p?.primary_image ?? null,
      store_id: p?.store_id ?? 0,
      store_name: p?.store_name ?? 'متجر',
      store_username: p?.store_username ?? null,
      currency: p?.currency ?? 'YER',
      unit_price: price,
      effective_price: price,
      has_active_offer: false,
      quantity: entry.quantity,
      available_quantity: Math.max(entry.quantity, p?.quantity ?? 99),
      line_total: String((Number(price) || 0) * entry.quantity),
      payment_options: p?.payment_options,
    };
  });
  return {
    items,
    total_items_count: items.reduce((s, it) => s + it.quantity, 0),
    groups: buildCartGroupsFromItems(items),
  };
}

// ============================================================================
// Cart & Orders API Calls
// ============================================================================

export async function getCart(): Promise<CartResponse> {
  const data = await apiClient<unknown>('/api/v1/cart');
  return normalizeCartResponse(data);
}

export async function addCartItem(
  productId: number,
  quantity = 1,
): Promise<CartResponse> {
  const data = await apiClient<unknown>('/api/v1/cart/items', {
    method: 'POST',
    body: JSON.stringify({ product_id: productId, quantity }),
  });
  return normalizeCartResponse(data);
}

export async function updateCartItem(
  itemId: number,
  quantity: number,
): Promise<CartResponse> {
  const data = await apiClient<unknown>(`/api/v1/cart/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify({ quantity }),
  });
  return normalizeCartResponse(data);
}

export async function removeCartItem(itemId: number): Promise<void> {
  await apiClient<unknown>(`/api/v1/cart/items/${itemId}`, {
    method: 'DELETE',
  });
}

export async function clearCart(): Promise<void> {
  await apiClient<unknown>('/api/v1/cart', { method: 'DELETE' });
}

export async function syncGuestCart(entries: GuestCartEntry[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    await apiClient<unknown>('/api/v1/cart/sync', {
      method: 'POST',
      body: JSON.stringify({
        items: entries.map((e) => ({
          product_id: e.product_id,
          quantity: e.quantity,
        })),
      }),
    });
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 404) {
      for (const entry of entries) {
        try {
          await addCartItem(entry.product_id, entry.quantity);
        } catch {
          // continue syncing remaining items
        }
      }
      return;
    }
    throw err;
  }
}

function buildCheckoutBody(
  payload: CheckoutCartPayload | DirectOrderPayload,
  extraFields?: Record<string, string>,
): BodyInit {
  if (payload.payment_receipt) {
    const formData = new FormData();
    formData.append(
      'delivery_address',
      JSON.stringify(payload.delivery_address),
    );
    formData.append('district_id', String(payload.delivery_address.district_id));
    formData.append('recipient_name', payload.delivery_address.recipient_name);
    formData.append('phone', payload.delivery_address.phone);
    formData.append('address_line', payload.delivery_address.address_line);
    formData.append('payment_method', payload.payment_method);
    if (payload.payment_reference?.trim()) {
      formData.append('payment_reference', payload.payment_reference.trim());
    }
    formData.append('payment_receipt', payload.payment_receipt);
    if (payload.customer_note?.trim()) {
      formData.append('customer_note', payload.customer_note.trim());
    }
    if (extraFields) {
      for (const [k, v] of Object.entries(extraFields)) {
        formData.append(k, v);
      }
    }
    return formData;
  }

  return JSON.stringify({
    ...payload,
    payment_receipt: undefined,
  });
}

export async function checkoutCart(
  payload: CheckoutCartPayload,
): Promise<OrderRecord[]> {
  const extra: Record<string, string> = {};
  if (payload.store_id) extra.store_id = String(payload.store_id);
  if (payload.currency) extra.currency = payload.currency;

  const data = await apiClient<unknown>('/api/v1/orders/checkout', {
    method: 'POST',
    body: buildCheckoutBody(payload, extra),
  });

  if (Array.isArray(data)) {
    return data.map(normalizeOrder);
  }
  const raw = (typeof data === 'object' && data !== null ? data : {}) as RawRecord;
  if (Array.isArray(raw.orders)) {
    return raw.orders.map(normalizeOrder);
  }
  return [normalizeOrder(data)];
}

export async function createDirectOrder(
  payload: DirectOrderPayload,
): Promise<OrderRecord> {
  const data = await apiClient<unknown>('/api/v1/orders/direct', {
    method: 'POST',
    body: buildCheckoutBody(payload, {
      product_id: String(payload.product_id),
      quantity: String(payload.quantity),
    }),
  });
  return normalizeOrder(data);
}

export async function listMyOrders(status?: string): Promise<OrderRecord[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    `/api/v1/orders${query}`,
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeOrder);
}

export async function getOrderById(orderId: number): Promise<OrderRecord> {
  const data = await apiClient<unknown>(`/api/v1/orders/${orderId}`);
  return normalizeOrder(data);
}

export async function cancelOrder(orderId: number): Promise<OrderRecord> {
  const data = await apiClient<unknown>(`/api/v1/orders/${orderId}/cancel`, {
    method: 'POST',
  });
  return normalizeOrder(data);
}

export async function listStoreOrders(
  storeId: number,
  status?: string,
): Promise<OrderRecord[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    `/api/v1/stores/${storeId}/orders${query}`,
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeOrder);
}

export async function updateStoreOrderStatus(
  storeId: number,
  orderId: number,
  payload: { status: OrderStatus; merchant_note?: string },
): Promise<OrderRecord> {
  const data = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/orders/${orderId}/status`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return normalizeOrder(data);
}
