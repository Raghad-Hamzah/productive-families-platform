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
    category: String(raw.category ?? 'general'),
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
