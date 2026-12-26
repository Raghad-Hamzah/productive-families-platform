import { ApiClientError, apiClient } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import type { PaginatedResponse } from '../types/common';
import type {
  StoreBlockedUser,
  StoreEmployee,
  StoreEmployeePermission,
  StoreEmployeeStatus,
  StoreFollower,
  StorePaymentAccount,
  VerificationDocument,
  VerificationDocumentStatus,
  VerificationDocumentType,
} from '../types/stores';

const RAW_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';
const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '').replace(
  /\/api\/v1$/,
  '',
);

const VALID_DOC_TYPES: readonly VerificationDocumentType[] = [
  'identity',
  'license',
  'social_link',
  'text_note',
  'other',
];
const VALID_DOC_STATUSES: readonly VerificationDocumentStatus[] = [
  'pending',
  'approved',
  'rejected',
];
const VALID_EMPLOYEE_STATUSES: readonly StoreEmployeeStatus[] = [
  'pending',
  'active',
  'suspended',
  'ended',
  'rejected',
];
const VALID_EMPLOYEE_PERMISSIONS: readonly StoreEmployeePermission[] = [
  'manage_products',
  'manage_orders',
  'reply_to_conversations',
  'view_notifications',
  'view_analytics',
  'manage_campaign_products',
];

export type VerificationDocumentItem = VerificationDocument & {
  store_name?: string;
};

export type StoreEmployeeItem = StoreEmployee & {
  user_email?: string;
  user_name?: string;
  user_username?: string | null;
  store_name?: string;
  owner_name?: string;
};

export type EmployeeCandidateItem = {
  id: number;
  full_name: string;
  email: string;
  username?: string | null;
};

export type StoreActivityLogItem = {
  id: number;
  actor_id: number | null;
  actor_name: string;
  actor_username?: string | null;
  actor_email?: string | null;
  action: string;
  action_label?: string;
  target_type: string;
  target_label?: string;
  target_id: number | null;
  details?: string;
  created_at: string;
};

export type UploadVerificationDocumentPayload = {
  document_type: VerificationDocumentType;
  file?: File | null;
  external_url?: string;
  note?: string;
};

export type StorePaymentAccountPayload = {
  provider_name: string;
  account_name: string;
  account_number: string;
  is_active?: boolean;
};

export type InviteEmployeePayload = {
  email?: string;
  username?: string;
  identifier?: string;
  user_id?: number;
  permissions: StoreEmployeePermission[];
};

export type UpdateEmployeePayload = {
  permissions?: StoreEmployeePermission[];
  employment_status?: 'active' | 'suspended' | 'ended';
};

type RawRecord = Record<string, unknown>;

function unwrapList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'results' in payload &&
    Array.isArray((payload as PaginatedResponse<T>).results)
  ) {
    return (payload as PaginatedResponse<T>).results;
  }
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'data' in payload &&
    Array.isArray((payload as { data?: unknown }).data)
  ) {
    return (payload as { data: T[] }).data;
  }
  return [];
}

function unwrapObject(payload: unknown): RawRecord {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'data' in payload &&
    typeof (payload as { data?: unknown }).data === 'object' &&
    (payload as { data?: unknown }).data !== null &&
    !Array.isArray((payload as { data?: unknown }).data)
  ) {
    return (payload as { data: RawRecord }).data;
  }
  return (typeof payload === 'object' && payload !== null ? payload : {}) as RawRecord;
}

function normalizeVerificationDocument(
  input: unknown,
): VerificationDocumentItem {
  const raw = unwrapObject(input);
  const docType =
    typeof raw.document_type === 'string' &&
    (VALID_DOC_TYPES as readonly string[]).includes(raw.document_type)
      ? (raw.document_type as VerificationDocumentType)
      : 'other';
  const status =
    typeof raw.status === 'string' &&
    (VALID_DOC_STATUSES as readonly string[]).includes(raw.status)
      ? (raw.status as VerificationDocumentStatus)
      : 'pending';

  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    store_id:
      typeof raw.store_id === 'number'
        ? raw.store_id
        : typeof raw.store === 'number'
          ? raw.store
          : 0,
    store_name: typeof raw.store_name === 'string' ? raw.store_name : undefined,
    document_type: docType,
    file: typeof raw.file === 'string' && raw.file ? raw.file : null,
    external_url: typeof raw.external_url === 'string' ? raw.external_url : '',
    note: typeof raw.note === 'string' ? raw.note : '',
    status,
    reviewed_by_id:
      typeof raw.reviewed_by_id === 'number' ? raw.reviewed_by_id : null,
    review_note: typeof raw.review_note === 'string' ? raw.review_note : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    reviewed_at: typeof raw.reviewed_at === 'string' ? raw.reviewed_at : null,
  };
}

function normalizeStoreEmployee(input: unknown): StoreEmployeeItem {
  const raw = unwrapObject(input);
  const status =
    typeof raw.employment_status === 'string' &&
    (VALID_EMPLOYEE_STATUSES as readonly string[]).includes(
      raw.employment_status,
    )
      ? (raw.employment_status as StoreEmployeeStatus)
      : 'pending';

  const permissions = Array.isArray(raw.permissions)
    ? raw.permissions.filter(
        (item): item is StoreEmployeePermission =>
          typeof item === 'string' &&
          (VALID_EMPLOYEE_PERMISSIONS as readonly string[]).includes(item),
      )
    : [];

  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    user_id:
      typeof raw.user_id === 'number'
        ? raw.user_id
        : typeof raw.user === 'number'
          ? raw.user
          : 0,
    store_id:
      typeof raw.store_id === 'number'
        ? raw.store_id
        : typeof raw.store === 'number'
          ? raw.store
          : 0,
    user_email:
      typeof raw.user_email === 'string'
        ? raw.user_email
        : typeof raw.email === 'string'
          ? raw.email
          : undefined,
    user_name:
      typeof raw.user_name === 'string'
        ? raw.user_name
        : typeof raw.full_name === 'string'
          ? raw.full_name
          : undefined,
    user_username:
      typeof raw.user_username === 'string' && raw.user_username
        ? raw.user_username
        : typeof raw.username === 'string' && raw.username
          ? raw.username
          : null,
    store_name: typeof raw.store_name === 'string' ? raw.store_name : undefined,
    owner_name: typeof raw.owner_name === 'string' ? raw.owner_name : undefined,
    employment_status: status,
    permissions,
    invited_by_id:
      typeof raw.invited_by_id === 'number' ? raw.invited_by_id : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

export async function listVerificationDocuments(
  storeId: number,
): Promise<VerificationDocumentItem[]> {
  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/verification-documents`,
  );
  return unwrapList<unknown>(response).map(normalizeVerificationDocument);
}

export async function uploadVerificationDocument(
  storeId: number,
  payload: UploadVerificationDocumentPayload,
): Promise<VerificationDocumentItem> {
  if (payload.file) {
    const formData = new FormData();
    formData.append('document_type', payload.document_type);
    formData.append('file', payload.file);
    if (payload.external_url?.trim()) {
      formData.append('external_url', payload.external_url.trim());
    }
    if (payload.note?.trim()) {
      formData.append('note', payload.note.trim());
    }

    const response = await apiClient<unknown>(
      `/api/v1/stores/${storeId}/verification-documents`,
      {
        method: 'POST',
        body: formData,
      },
    );
    return normalizeVerificationDocument(response);
  }

  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/verification-documents`,
    {
      method: 'POST',
      body: JSON.stringify({
        document_type: payload.document_type,
        ...(payload.external_url?.trim()
          ? { external_url: payload.external_url.trim() }
          : {}),
        ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
      }),
    },
  );
  return normalizeVerificationDocument(response);
}

export async function deleteVerificationDocument(
  storeId: number,
  documentId: number,
): Promise<void> {
  await apiClient<unknown>(
    `/api/v1/stores/${storeId}/verification-documents/${documentId}`,
    { method: 'DELETE' },
  );
}

export async function fetchProtectedDocumentBlob(
  documentId: number,
): Promise<Blob> {
  const headers = new Headers();
  const token = tokenStorage.getAccess();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(
    `${API_BASE_URL}/api/v1/verification-documents/${documentId}/file`,
    { headers },
  );

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      'تعذر تحميل ملف الوثيقة المحمي.',
    );
  }

  return response.blob();
}

export async function listStoreEmployees(
  storeId: number,
): Promise<StoreEmployeeItem[]> {
  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/employees`,
  );
  return unwrapList<unknown>(response).map(normalizeStoreEmployee);
}

export async function inviteStoreEmployee(
  storeId: number,
  payload: InviteEmployeePayload,
): Promise<StoreEmployeeItem> {
  const bodyPayload: Record<string, unknown> = {
    permissions: payload.permissions,
  };
  if (payload.email?.trim()) {
    bodyPayload.email = payload.email.trim().toLowerCase();
  }
  if (payload.username?.trim()) {
    bodyPayload.username = payload.username.trim().replace(/^@+/, '');
  }
  if (payload.identifier?.trim()) {
    bodyPayload.identifier = payload.identifier.trim();
  }
  if (typeof payload.user_id === 'number' && payload.user_id > 0) {
    bodyPayload.user_id = payload.user_id;
  }

  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/employees`,
    {
      method: 'POST',
      body: JSON.stringify(bodyPayload),
    },
  );
  return normalizeStoreEmployee(response);
}

export async function searchEmployeeCandidates(
  storeId: number,
  query: string,
): Promise<EmployeeCandidateItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/employee-candidates?q=${encodeURIComponent(trimmed)}`,
  );
  return unwrapList<unknown>(response)
    .map((entry): EmployeeCandidateItem | null => {
      const raw = unwrapObject(entry);
      const id = typeof raw.id === 'number' ? raw.id : 0;
      const email = typeof raw.email === 'string' ? raw.email : '';
      if (!id && !email) return null;
      return {
        id,
        full_name:
          typeof raw.full_name === 'string'
            ? raw.full_name
            : typeof raw.user_name === 'string'
              ? raw.user_name
              : email || `مستخدم #${id}`,
        email,
        username:
          typeof raw.username === 'string' && raw.username
            ? raw.username
            : null,
      };
    })
    .filter((item): item is EmployeeCandidateItem => item !== null);
}

export async function listStoreActivityLogs(
  storeId: number,
  employeeUserId?: number,
): Promise<StoreActivityLogItem[]> {
  const query =
    typeof employeeUserId === 'number' && employeeUserId > 0
      ? `?actor_id=${employeeUserId}`
      : '';
  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/activity-logs${query}`,
  );
  return unwrapList<unknown>(response).map((entry) => {
    const raw = unwrapObject(entry);
    const meta =
      typeof raw.metadata === 'object' && raw.metadata !== null
        ? (raw.metadata as Record<string, unknown>)
        : null;
    const detailsObj =
      typeof raw.details === 'object' &&
      raw.details !== null &&
      !Array.isArray(raw.details)
        ? (raw.details as Record<string, unknown>)
        : null;

    let detailsText: string | undefined;
    if (typeof raw.details_text === 'string' && raw.details_text.trim()) {
      detailsText = raw.details_text.trim();
    } else if (typeof raw.details === 'string' && raw.details.trim()) {
      detailsText = raw.details.trim();
    } else if (detailsObj) {
      const candidateKeys = [
        'product_name',
        'title',
        'employee_name',
        'campaign_name',
        'provider_name',
        'blocked_user_email',
        'follower_email',
        'name',
        'store_name',
        'email',
        'username',
      ];
      const parts: string[] = [];
      for (const key of candidateKeys) {
        const val = detailsObj[key];
        if (typeof val === 'string' && val.trim()) {
          parts.push(val.trim());
        }
      }
      if (parts.length > 0) {
        detailsText = parts.join(' • ');
      }
    } else if (typeof raw.description === 'string' && raw.description.trim()) {
      detailsText = raw.description.trim();
    } else if (typeof meta?.name === 'string' && meta.name.trim()) {
      detailsText = meta.name.trim();
    } else if (typeof meta?.product_name === 'string' && meta.product_name.trim()) {
      detailsText = meta.product_name.trim();
    }

    return {
      id: typeof raw.id === 'number' ? raw.id : 0,
      actor_id:
        typeof raw.actor_id === 'number'
          ? raw.actor_id
          : typeof raw.user_id === 'number'
            ? raw.user_id
            : null,
      actor_name:
        typeof raw.actor_name === 'string' && raw.actor_name.trim()
          ? raw.actor_name.trim()
          : typeof raw.user_name === 'string' && raw.user_name.trim()
            ? raw.user_name.trim()
            : typeof raw.actor_email === 'string'
              ? raw.actor_email
              : 'موظف',
      actor_username:
        typeof raw.actor_username === 'string' && raw.actor_username
          ? raw.actor_username
          : null,
      actor_email:
        typeof raw.actor_email === 'string' ? raw.actor_email : null,
      action: typeof raw.action === 'string' ? raw.action : '',
      action_label:
        typeof raw.action_label === 'string' && raw.action_label.trim()
          ? raw.action_label.trim()
          : undefined,
      target_type: typeof raw.target_type === 'string' ? raw.target_type : '',
      target_label:
        typeof raw.target_label === 'string' && raw.target_label.trim()
          ? raw.target_label.trim()
          : undefined,
      target_id: typeof raw.target_id === 'number' ? raw.target_id : null,
      details: detailsText,
      created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    };
  });
}

export async function updateStoreEmployee(
  storeId: number,
  employeeId: number,
  payload: UpdateEmployeePayload,
): Promise<StoreEmployeeItem> {
  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/employees/${employeeId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return normalizeStoreEmployee(response);
}

export async function listEmployeeInvitations(): Promise<StoreEmployeeItem[]> {
  const response = await apiClient<unknown>('/api/v1/employee-invitations');
  return unwrapList<unknown>(response).map(normalizeStoreEmployee);
}

export async function respondToEmployeeInvitation(
  employeeId: number,
  action: 'accept' | 'reject',
): Promise<StoreEmployeeItem> {
  const response = await apiClient<unknown>(
    `/api/v1/employee-invitations/${employeeId}/respond`,
    {
      method: 'POST',
      body: JSON.stringify({ action }),
    },
  );
  return normalizeStoreEmployee(response);
}

export async function leaveStoreEmployment(storeId: number): Promise<void> {
  await apiClient<unknown>(`/api/v1/stores/${storeId}/employees/leave`, {
    method: 'POST',
  });
}

export async function listStorePaymentAccounts(
  storeId: number,
): Promise<StorePaymentAccount[]> {
  const response = await apiClient<unknown>(
    `/api/v1/stores/${storeId}/payment-accounts`,
  );
  return unwrapList<StorePaymentAccount>(response);
}

export async function createStorePaymentAccount(
  storeId: number,
  payload: StorePaymentAccountPayload,
): Promise<StorePaymentAccount> {
  const response = await apiClient<StorePaymentAccount>(
    `/api/v1/stores/${storeId}/payment-accounts`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return response;
}

export async function updateStorePaymentAccount(
  storeId: number,
  accountId: number,
  payload: Partial<StorePaymentAccountPayload>,
): Promise<StorePaymentAccount> {
  const response = await apiClient<StorePaymentAccount>(
    `/api/v1/stores/${storeId}/payment-accounts/${accountId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return response;
}

export async function deleteStorePaymentAccount(
  storeId: number,
  accountId: number,
): Promise<void> {
  await apiClient<unknown>(
    `/api/v1/stores/${storeId}/payment-accounts/${accountId}`,
    { method: 'DELETE' },
  );
}

export async function listStoreBlocks(
  storeId: number,
): Promise<StoreBlockedUser[]> {
  const response = await apiClient<unknown>(`/api/v1/stores/${storeId}/blocks`);
  return unwrapList<StoreBlockedUser>(response);
}

export async function blockStoreUser(
  storeId: number,
  payload: { email?: string; user_id?: number; reason?: string },
): Promise<StoreBlockedUser> {
  return apiClient<StoreBlockedUser>(`/api/v1/stores/${storeId}/blocks`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function unblockStoreUser(
  storeId: number,
  userId: number,
): Promise<void> {
  await apiClient<unknown>(`/api/v1/stores/${storeId}/blocks/${userId}`, {
    method: 'DELETE',
  });
}

export async function listStoreFollowers(
  storeId: number,
): Promise<StoreFollower[]> {
  try {
    const response = await apiClient<unknown>(
      `/api/v1/stores/${storeId}/followers`,
    );
    return unwrapList<StoreFollower>(response);
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      (error.status === 404 || error.status === 405)
    ) {
      return [];
    }
    throw error;
  }
}

export async function removeStoreFollower(
  storeId: number,
  userId: number,
): Promise<void> {
  await apiClient<unknown>(
    `/api/v1/stores/${storeId}/followers/${userId}`,
    { method: 'DELETE' },
  );
}