import { apiClient } from '../api/apiClient';
import type { PaginatedResponse } from '../types/common';

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export type SupportTicketItem = {
  id: number;
  subject: string;
  category: string;
  message: string;
  status: SupportTicketStatus;
  store_id?: number | null;
  store_name?: string | null;
  user_name?: string;
  user_email?: string;
  admin_reply?: string | null;
  created_at: string;
  updated_at?: string;
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'مفتوحة',
  in_progress: 'قيد المعالجة',
  resolved: 'تم الحل',
  closed: 'مغلقة',
};

type RawRecord = Record<string, unknown>;

function normalizeTicket(input: unknown): SupportTicketItem {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const valid: readonly SupportTicketStatus[] = [
    'open',
    'in_progress',
    'resolved',
    'closed',
  ];
  const status: SupportTicketStatus =
    typeof raw.status === 'string' && (valid as readonly string[]).includes(raw.status)
      ? (raw.status as SupportTicketStatus)
      : 'open';

  return {
    id: Number(raw.id ?? 0),
    subject: String(raw.subject ?? ''),
    category: String(raw.category ?? 'other'),
    message: String(raw.message ?? ''),
    status,
    store_id: typeof raw.store_id === 'number' ? raw.store_id : null,
    store_name: typeof raw.store_name === 'string' ? raw.store_name : null,
    user_name: typeof raw.user_name === 'string' ? raw.user_name : undefined,
    user_email: typeof raw.user_email === 'string' ? raw.user_email : undefined,
    admin_reply: typeof raw.admin_reply === 'string' ? raw.admin_reply : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export async function createSupportTicket(payload: {
  subject: string;
  category: string;
  message: string;
  store_id?: number;
}): Promise<SupportTicketItem> {
  const data = await apiClient<unknown>('/api/v1/support/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return normalizeTicket(data);
}

export async function listMySupportTickets(): Promise<SupportTicketItem[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    '/api/v1/support/tickets',
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeTicket);
}

export async function listAdminSupportTickets(): Promise<SupportTicketItem[]> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    '/api/v1/admin/support/tickets',
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeTicket);
}

export async function updateAdminSupportTicket(
  ticketId: number,
  payload: { status?: SupportTicketStatus; admin_reply?: string },
): Promise<SupportTicketItem> {
  const data = await apiClient<unknown>(
    `/api/v1/admin/support/tickets/${ticketId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return normalizeTicket(data);
}

export type StoreSupportChatMessage = {
  id: number;
  sender_role: 'store' | 'admin';
  sender_name: string;
  body: string;
  created_at: string;
};

export type AdminStoreSupportThread = {
  store_id: number;
  store_name: string;
  store_username?: string | null;
  unread_count: number;
  last_message_preview?: string;
  last_message_at?: string;
};

function normalizeSupportChatMessage(input: unknown): StoreSupportChatMessage {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  const roleRaw = String(raw.sender_role ?? raw.sender_type ?? raw.role ?? 'store').toLowerCase();
  const senderRole: 'store' | 'admin' =
    roleRaw === 'admin' || roleRaw === 'staff' || roleRaw === 'support'
      ? 'admin'
      : 'store';
  return {
    id: Number(raw.id ?? 0),
    sender_role: senderRole,
    sender_name: String(
      raw.sender_name ??
        (senderRole === 'admin' ? 'فريق دعم نتاج' : 'المتجر'),
    ),
    body: String(raw.body ?? raw.message ?? raw.content ?? ''),
    created_at: String(raw.created_at ?? ''),
  };
}

function normalizeStoreSupportThread(input: unknown): AdminStoreSupportThread {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as RawRecord;
  return {
    store_id: Number(raw.store_id ?? raw.id ?? 0),
    store_name: String(raw.store_name ?? raw.name ?? 'متجر'),
    store_username:
      typeof raw.store_username === 'string' ? raw.store_username : null,
    unread_count: Number(raw.unread_count ?? 0) || 0,
    last_message_preview:
      typeof raw.last_message_preview === 'string'
        ? raw.last_message_preview
        : typeof raw.last_message === 'string'
          ? raw.last_message
          : undefined,
    last_message_at:
      typeof raw.last_message_at === 'string'
        ? raw.last_message_at
        : typeof raw.updated_at === 'string'
          ? raw.updated_at
          : undefined,
  };
}

export async function getStoreSupportChat(
  storeId: number,
): Promise<StoreSupportChatMessage[]> {
  const data = await apiClient<
    PaginatedResponse<unknown> | { messages?: unknown[] } | unknown[]
  >(`/api/v1/stores/${storeId}/support-chat`);
  const list = Array.isArray(data)
    ? data
    : Array.isArray((data as { messages?: unknown[] })?.messages)
      ? ((data as { messages?: unknown[] }).messages ?? [])
      : Array.isArray((data as PaginatedResponse<unknown>)?.results)
        ? (data as PaginatedResponse<unknown>).results
        : [];
  return list.map(normalizeSupportChatMessage);
}

export async function sendStoreSupportChatMessage(
  storeId: number,
  body: string,
): Promise<StoreSupportChatMessage> {
  const trimmed = body.trim();
  const data = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/support-chat`,
    {
      method: 'POST',
      body: JSON.stringify({ body: trimmed, message: trimmed }),
    },
  );
  return normalizeSupportChatMessage(data);
}

export async function listAdminStoreSupportChats(): Promise<
  AdminStoreSupportThread[]
> {
  const data = await apiClient<PaginatedResponse<unknown> | unknown[]>(
    '/api/v1/admin/support/store-chats',
  );
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.results)
      ? data.results
      : [];
  return list.map(normalizeStoreSupportThread);
}

export async function getAdminStoreSupportChatMessages(
  storeId: number,
): Promise<StoreSupportChatMessage[]> {
  const data = await apiClient<
    PaginatedResponse<unknown> | { messages?: unknown[] } | unknown[]
  >(`/api/v1/admin/support/store-chats/${storeId}/messages`);
  const list = Array.isArray(data)
    ? data
    : Array.isArray((data as { messages?: unknown[] })?.messages)
      ? ((data as { messages?: unknown[] }).messages ?? [])
      : Array.isArray((data as PaginatedResponse<unknown>)?.results)
        ? (data as PaginatedResponse<unknown>).results
        : [];
  return list.map(normalizeSupportChatMessage);
}

export async function sendAdminStoreSupportChatReply(
  storeId: number,
  body: string,
): Promise<StoreSupportChatMessage> {
  const trimmed = body.trim();
  const data = await apiClient<unknown>(
    `/api/v1/admin/support/store-chats/${storeId}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ body: trimmed, message: trimmed }),
    },
  );
  return normalizeSupportChatMessage(data);
}
