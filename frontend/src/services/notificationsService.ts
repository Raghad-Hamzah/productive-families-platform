import { apiClient } from '../api/apiClient';
import type { PaginatedResponse } from '../types/common';

export type NotificationItem = {
  id: number;
  title: string;
  body: string;
  notification_type?: string;
  context?: string | null;
  is_read: boolean;
  related_object_type?: string | null;
  related_object_id?: number | null;
  store_id?: number | null;
  created_at: string;
};

export type NotificationPreferences = {
  order_updates: boolean;
  new_messages: boolean;
  store_updates: boolean;
  offers_and_campaigns: boolean;
  product_comments: boolean;
};

type RawRecord = Record<string, unknown>;

function normalizeNotification(input: unknown): NotificationItem {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const meta =
    typeof raw.metadata === 'object' && raw.metadata !== null
      ? (raw.metadata as RawRecord)
      : null;
  const rawContext = raw.context ?? meta?.context;
  const rawStoreId = raw.store_id ?? meta?.store_id;
  return {
    id: Number(raw.id ?? 0),
    title: String(raw.title ?? 'إشعار جديد'),
    body: String(raw.body ?? raw.message ?? ''),
    notification_type:
      typeof raw.notification_type === 'string'
        ? raw.notification_type
        : undefined,
    context:
      typeof rawContext === 'string' && rawContext.trim()
        ? rawContext.trim().toLowerCase()
        : null,
    is_read: Boolean(raw.is_read),
    related_object_type:
      typeof raw.related_object_type === 'string'
        ? raw.related_object_type
        : null,
    related_object_id:
      typeof raw.related_object_id === 'number'
        ? raw.related_object_id
        : null,
    store_id:
      typeof rawStoreId === 'number'
        ? rawStoreId
        : typeof rawStoreId === 'string' && /^\d+$/.test(rawStoreId)
          ? Number(rawStoreId)
          : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
  };
}

export async function getUnreadNotificationsCount(): Promise<number> {
  const data = await apiClient<RawRecord>('/api/v1/notifications/unread-count');
  return Number(data?.unread_count ?? data?.count ?? 0) || 0;
}

export async function listNotifications(): Promise<NotificationItem[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    '/api/v1/notifications',
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeNotification);
}

export async function markNotificationRead(id: number): Promise<void> {
  await apiClient<unknown>(`/api/v1/notifications/${id}/read`, {
    method: 'POST',
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient<unknown>('/api/v1/notifications/read-all', {
    method: 'POST',
  });
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const raw = await apiClient<RawRecord>('/api/v1/notifications/preferences');
  return {
    order_updates: raw.order_updates !== false,
    new_messages: raw.new_messages !== false,
    store_updates: raw.store_updates !== false,
    offers_and_campaigns: raw.offers_and_campaigns !== false,
    product_comments: raw.product_comments !== false,
  };
}

export async function updateNotificationPreferences(
  payload: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const raw = await apiClient<RawRecord>('/api/v1/notifications/preferences', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return {
    order_updates: raw.order_updates !== false,
    new_messages: raw.new_messages !== false,
    store_updates: raw.store_updates !== false,
    offers_and_campaigns: raw.offers_and_campaigns !== false,
    product_comments: raw.product_comments !== false,
  };
}
