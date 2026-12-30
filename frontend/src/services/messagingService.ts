import { apiClient } from '../api/apiClient';
import type { PaginatedResponse } from '../types/common';

export type ConversationItem = {
  id: number;
  store_id: number;
  store_name: string;
  customer_id: number;
  customer_name: string;
  customer_email?: string;
  order_id?: number | null;
  order_number?: string | null;
  last_message?: string | null;
  last_message_at?: string | null;
  unread_count: number;
  is_customer_blocked: boolean;
  created_at: string;
};

export type ConversationMessage = {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_name?: string;
  sender_type?: 'customer' | 'store' | 'user' | 'merchant';
  body: string;
  image?: string | null;
  is_read?: boolean;
  created_at: string;
};

export type ConversationOrderItem = {
  id: number;
  product_id: number;
  product_name: string;
  product_image?: string | null;
  quantity: number;
  unit_price?: string;
  line_total?: string;
};

export type ConversationOrderRecord = {
  id: number;
  order_id: number;
  order_number: string;
  status: string;
  product_name: string;
  product_image?: string | null;
  items: ConversationOrderItem[];
  store_id?: number;
  customer_id?: number;
  currency?: 'YER' | 'SAR';
  total_amount?: string;
  created_at?: string;
};

type RawRecord = Record<string, unknown>;

function normalizeConversation(input: unknown): ConversationItem {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const lastMsgObj =
    typeof raw.last_message === 'object' && raw.last_message !== null
      ? (raw.last_message as RawRecord)
      : null;
  const lastMsgText =
    typeof raw.last_message === 'string'
      ? raw.last_message
      : typeof lastMsgObj?.body === 'string'
        ? lastMsgObj.body
        : typeof lastMsgObj?.message === 'string'
          ? lastMsgObj.message
          : typeof raw.last_message_preview === 'string'
            ? raw.last_message_preview
            : null;
  return {
    id: Number(raw.id ?? 0),
    store_id: Number(raw.store_id ?? raw.store ?? 0),
    store_name: String(raw.store_name ?? 'متجر'),
    customer_id: Number(raw.customer_id ?? raw.user_id ?? raw.customer ?? 0),
    customer_name: String(
      raw.customer_name ?? raw.user_name ?? raw.customer_email ?? 'عميل',
    ),
    customer_email:
      typeof raw.customer_email === 'string' ? raw.customer_email : undefined,
    order_id: typeof raw.order_id === 'number' ? raw.order_id : null,
    order_number:
      typeof raw.order_number === 'string' ? raw.order_number : null,
    last_message: lastMsgText,
    last_message_at:
      typeof raw.last_message_at === 'string'
        ? raw.last_message_at
        : typeof lastMsgObj?.created_at === 'string'
          ? lastMsgObj.created_at
          : typeof raw.updated_at === 'string'
            ? raw.updated_at
            : null,
    unread_count: Number(raw.unread_count ?? 0) || 0,
    is_customer_blocked: Boolean(raw.is_customer_blocked),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
  };
}

function normalizeMessage(input: unknown): ConversationMessage {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  return {
    id: Number(raw.id ?? 0),
    conversation_id: Number(raw.conversation_id ?? raw.conversation ?? 0),
    sender_id: Number(raw.sender_id ?? raw.sender ?? 0),
    sender_name:
      typeof raw.sender_name === 'string' ? raw.sender_name : undefined,
    sender_type:
      typeof raw.sender_type === 'string'
        ? (raw.sender_type as ConversationMessage['sender_type'])
        : undefined,
    body: String(raw.body ?? raw.message ?? raw.content ?? ''),
    image:
      typeof raw.image === 'string'
        ? raw.image
        : typeof raw.attachment === 'string'
          ? raw.attachment
          : null,
    is_read: typeof raw.is_read === 'boolean' ? raw.is_read : undefined,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
  };
}

export async function createOrOpenConversation(payload: {
  store_id: number;
  order_id?: number;
  customer_id?: number;
}): Promise<ConversationItem> {
  const data = await apiClient<unknown>('/api/v1/conversations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return normalizeConversation(data);
}

export async function openStoreConversation(
  storeId: number,
  payload: { customer_id: number; order_id?: number },
): Promise<ConversationItem> {
  const data = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/conversations`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return normalizeConversation(data);
}

export async function listCustomerConversations(): Promise<ConversationItem[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    '/api/v1/conversations',
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeConversation);
}

export async function listStoreConversations(
  storeId: number,
): Promise<ConversationItem[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    `/api/v1/stores/${storeId}/conversations`,
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeConversation);
}

export async function listConversationMessages(
  conversationId: number,
): Promise<ConversationMessage[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    `/api/v1/conversations/${conversationId}/messages`,
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeMessage);
}

function normalizeConversationOrder(input: unknown): ConversationOrderRecord {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: ConversationOrderItem[] = rawItems.map((entry, idx) => {
    const item = (typeof entry === 'object' && entry !== null ? entry : {}) as RawRecord;
    return {
      id: Number(item.id ?? idx + 1),
      product_id: Number(item.product_id ?? item.product ?? 0),
      product_name: String(item.product_name ?? 'منتج'),
      product_image:
        typeof item.product_image === 'string'
          ? item.product_image
          : typeof item.image === 'string'
            ? item.image
            : null,
      quantity: Number(item.quantity ?? 1) || 1,
      unit_price: item.unit_price != null ? String(item.unit_price) : undefined,
      line_total: item.line_total != null ? String(item.line_total) : undefined,
    };
  });

  const resolvedId = Number(raw.order_id ?? raw.id ?? 0);
  const firstItem = items[0];
  const productName = String(
    raw.product_name ?? firstItem?.product_name ?? 'منتج',
  );
  const productImage =
    typeof raw.product_image === 'string'
      ? raw.product_image
      : (firstItem?.product_image ?? null);

  return {
    id: resolvedId,
    order_id: resolvedId,
    order_number: String(raw.order_number ?? `#${resolvedId}`),
    status: String(raw.status ?? 'pending'),
    product_name: productName,
    product_image: productImage,
    items:
      items.length > 0
        ? items
        : [
            {
              id: 1,
              product_id: Number(raw.product_id ?? 0),
              product_name: productName,
              product_image: productImage,
              quantity: Number(raw.quantity ?? 1) || 1,
            },
          ],
    store_id: typeof raw.store_id === 'number' ? raw.store_id : undefined,
    customer_id: typeof raw.customer_id === 'number' ? raw.customer_id : undefined,
    currency: raw.currency === 'SAR' ? 'SAR' : 'YER',
    total_amount: raw.total_amount != null ? String(raw.total_amount) : undefined,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
  };
}

export async function listConversationOrders(
  conversationId: number,
): Promise<ConversationOrderRecord[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    `/api/v1/conversations/${conversationId}/orders`,
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeConversationOrder);
}

export async function sendConversationMessage(
  conversationId: number,
  body: string,
  imageFile?: File | null,
): Promise<ConversationMessage> {
  if (imageFile) {
    const form = new FormData();
    if (body.trim()) {
      form.append('body', body.trim());
    }
    form.append('image', imageFile);
    const data = await apiClient<unknown>(
      `/api/v1/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        body: form,
      },
    );
    return normalizeMessage(data);
  }
  const data = await apiClient<unknown>(
    `/api/v1/conversations/${conversationId}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ body: body.trim() }),
    },
  );
  return normalizeMessage(data);
}

export async function markConversationRead(
  conversationId: number,
): Promise<void> {
  await apiClient<unknown>(`/api/v1/conversations/${conversationId}/read`, {
    method: 'POST',
  });
}

export async function blockStoreCustomerById(
  storeId: number,
  userId: number,
): Promise<void> {
  await apiClient<unknown>(`/api/v1/stores/${storeId}/blocks`, {
    method: 'POST',
    body: JSON.stringify({ user_id: userId }),
  });
}

export async function unblockStoreCustomerById(
  storeId: number,
  userId: number,
): Promise<void> {
  await apiClient<unknown>(`/api/v1/stores/${storeId}/blocks/${userId}`, {
    method: 'DELETE',
  });
}
