import { apiClient } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import { mapAuthMeToProfile, type AuthMeProfile } from './authService';
import type { AdminPermissionCode, SupervisorPermission } from '../types/auth';
import type { PaginatedResponse } from '../types/common';
import type { StoreStatus } from '../types/stores';
import type { VerificationDocumentItem } from './storeManagementService';
import type { StoreDetails } from './storesService';

const VALID_ADMIN_PERMISSIONS: readonly AdminPermissionCode[] = [
  'manage_users',
  'manage_stores',
  'manage_verification_documents',
  'manage_products',
  'manage_comments',
  'manage_reports',
  'manage_subscriptions',
  'manage_campaigns',
  'view_platform_analytics',
];

const VALID_STORE_STATUSES: readonly StoreStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

export type TwoFactorSetupResponse = {
  provisioning_uri: string;
  manual_secret: string;
  is_enabled: boolean;
};

export type TwoFactorChallengeResponse = {
  challenge_id: number;
  expires_at?: string;
};

export type TwoFactorVerifyResponse = {
  accessToken: string | null;
  refreshToken: string | null;
  me: AuthMeProfile | null;
  verified: boolean;
  isEnabled?: boolean;
};

export type SupervisorPermissionItem = SupervisorPermission & {
  user_email?: string;
  user_name?: string;
  granted_by_email?: string;
};

export type AuditLogItem = {
  id: number;
  actor_id: number | null;
  actor_name?: string;
  actor_email?: string;
  action: string;
  action_label?: string;
  target_type: string;
  target_label?: string;
  target_id: number | null;
  metadata?: Record<string, unknown> | null;
  ip_address?: string | null;
  created_at: string;
};

type RawRecord = Record<string, unknown>;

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

function extractTwoFactorAuthSession(
  raw: RawRecord,
): TwoFactorVerifyResponse {
  const accessToken =
    typeof raw.access === 'string'
      ? raw.access
      : typeof raw.access_token === 'string'
        ? raw.access_token
        : null;

  const refreshToken =
    typeof raw.refresh === 'string'
      ? raw.refresh
      : typeof raw.refresh_token === 'string'
        ? raw.refresh_token
        : null;

  if (accessToken) {
    tokenStorage.setAccess(accessToken);
  }
  if (refreshToken) {
    tokenStorage.setRefresh(refreshToken);
  }

  const me =
    raw.user && typeof (raw.user as { id?: unknown }).id === 'number'
      ? mapAuthMeToProfile(raw.user)
      : null;

  return {
    accessToken,
    refreshToken,
    me,
    verified:
      me?.sessionUser.adminTwoFactorVerified ??
      Boolean(raw.admin_two_factor_verified ?? true),
    isEnabled:
      typeof raw.is_enabled === 'boolean' ? raw.is_enabled : undefined,
  };
}

function normalizeAdminStore(input: unknown): StoreDetails {
  const raw = unwrapObject(input);
  const status =
    typeof raw.status === 'string' &&
    (VALID_STORE_STATUSES as readonly string[]).includes(raw.status)
      ? (raw.status as StoreStatus)
      : 'pending';

  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    owner_id:
      typeof raw.owner_id === 'number'
        ? raw.owner_id
        : typeof raw.owner === 'number'
          ? raw.owner
          : 0,
    owner_name: typeof raw.owner_name === 'string' ? raw.owner_name : undefined,
    name: typeof raw.name === 'string' ? raw.name : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    logo: typeof raw.logo === 'string' ? raw.logo : null,
    cover_image: typeof raw.cover_image === 'string' ? raw.cover_image : null,
    district_id: typeof raw.district_id === 'number' ? raw.district_id : 0,
    district_name:
      typeof raw.district_name === 'string' ? raw.district_name : undefined,
    governorate_id:
      typeof raw.governorate_id === 'number' ? raw.governorate_id : undefined,
    governorate_name:
      typeof raw.governorate_name === 'string' ? raw.governorate_name : undefined,
    address: typeof raw.address === 'string' ? raw.address : '',
    status,
    is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
    pending_reports_count:
      typeof raw.pending_reports_count === 'number'
        ? raw.pending_reports_count
        : undefined,
    has_report_alert:
      raw.has_report_alert !== undefined
        ? Boolean(raw.has_report_alert)
        : undefined,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

function normalizeAdminDoc(input: unknown): VerificationDocumentItem {
  const raw = unwrapObject(input);
  const docType =
    raw.document_type === 'identity' ||
    raw.document_type === 'license' ||
    raw.document_type === 'social_link' ||
    raw.document_type === 'text_note' ||
    raw.document_type === 'other'
      ? raw.document_type
      : 'other';
  const status =
    raw.status === 'pending' ||
    raw.status === 'approved' ||
    raw.status === 'rejected'
      ? raw.status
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

function normalizeSupervisorPermission(
  input: unknown,
): SupervisorPermissionItem {
  const raw = unwrapObject(input);
  const permissionCode =
    typeof raw.permission_code === 'string' &&
    (VALID_ADMIN_PERMISSIONS as readonly string[]).includes(raw.permission_code)
      ? (raw.permission_code as AdminPermissionCode)
      : 'manage_stores';

  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    user_id:
      typeof raw.user_id === 'number'
        ? raw.user_id
        : typeof raw.user === 'number'
          ? raw.user
          : 0,
    user_email: typeof raw.user_email === 'string' ? raw.user_email : undefined,
    user_name: typeof raw.user_name === 'string' ? raw.user_name : undefined,
    permission_code: permissionCode,
    granted_by_id:
      typeof raw.granted_by_id === 'number' ? raw.granted_by_id : 0,
    granted_by_email:
      typeof raw.granted_by_email === 'string'
        ? raw.granted_by_email
        : undefined,
    is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

function normalizeAuditLog(input: unknown): AuditLogItem {
  const raw = unwrapObject(input);
  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    actor_id: typeof raw.actor_id === 'number' ? raw.actor_id : null,
    actor_name: typeof raw.actor_name === 'string' ? raw.actor_name : undefined,
    actor_email:
      typeof raw.actor_email === 'string' ? raw.actor_email : undefined,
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
    metadata:
      typeof raw.metadata === 'object' && raw.metadata !== null
        ? (raw.metadata as Record<string, unknown>)
        : null,
    ip_address: typeof raw.ip_address === 'string' ? raw.ip_address : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
  };
}

export async function setupAdminTwoFactor(): Promise<TwoFactorSetupResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/2fa/setup', {
    method: 'POST',
  });
  const raw = unwrapObject(response);
  return {
    provisioning_uri:
      typeof raw.provisioning_uri === 'string' ? raw.provisioning_uri : '',
    manual_secret:
      typeof raw.manual_secret === 'string' ? raw.manual_secret : '',
    is_enabled: Boolean(raw.is_enabled),
  };
}

export async function enableAdminTwoFactor(
  code: string,
): Promise<TwoFactorVerifyResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/2fa/enable', {
    method: 'POST',
    body: JSON.stringify({ code: code.trim() }),
  });
  const raw = unwrapObject(response);
  return extractTwoFactorAuthSession(raw);
}

export async function createAdminTwoFactorChallenge(): Promise<TwoFactorChallengeResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/2fa/challenge', {
    method: 'POST',
    body: JSON.stringify({ purpose: 'admin_panel' }),
  });
  const raw = unwrapObject(response);
  return {
    challenge_id: typeof raw.challenge_id === 'number' ? raw.challenge_id : 0,
    expires_at:
      typeof raw.expires_at === 'string' ? raw.expires_at : undefined,
  };
}

export async function verifyAdminTwoFactorChallenge(
  challengeId: number,
  code: string,
): Promise<TwoFactorVerifyResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/2fa/verify', {
    method: 'POST',
    body: JSON.stringify({
      challenge_id: challengeId,
      code: code.trim(),
    }),
  });
  const raw = unwrapObject(response);
  return extractTwoFactorAuthSession(raw);
}

export async function listAdminStores(
  status?: StoreStatus,
): Promise<StoreDetails[]> {
  const path = status
    ? `/api/v1/admin/stores?status=${encodeURIComponent(status)}`
    : '/api/v1/admin/stores';
  const response = await apiClient<unknown>(path);
  return unwrapList<unknown>(response).map(normalizeAdminStore);
}

export async function reviewAdminStore(
  storeId: number,
  payload: {
    status: 'approved' | 'rejected' | 'suspended';
    review_note?: string;
  },
): Promise<StoreDetails> {
  const body: Record<string, string> = { status: payload.status };
  if (payload.review_note && payload.review_note.trim()) {
    body.review_note = payload.review_note.trim();
  }

  const response = await apiClient<unknown>(
    `/api/v1/admin/stores/${storeId}/review`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
  return normalizeAdminStore(response);
}

export async function listAdminVerificationDocuments(
  status?: 'pending' | 'approved' | 'rejected',
): Promise<VerificationDocumentItem[]> {
  const path = status
    ? `/api/v1/admin/verification-documents?status=${encodeURIComponent(status)}`
    : '/api/v1/admin/verification-documents';
  const response = await apiClient<unknown>(path);
  return unwrapList<unknown>(response).map(normalizeAdminDoc);
}

export async function reviewAdminVerificationDocument(
  documentId: number,
  payload: {
    status: 'approved' | 'rejected';
    review_note?: string;
  },
): Promise<VerificationDocumentItem> {
  const body: Record<string, string> = { status: payload.status };
  if (payload.review_note && payload.review_note.trim()) {
    body.review_note = payload.review_note.trim();
  }

  const response = await apiClient<unknown>(
    `/api/v1/admin/verification-documents/${documentId}/review`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
  return normalizeAdminDoc(response);
}

export async function listSupervisorPermissions(): Promise<
  SupervisorPermissionItem[]
> {
  const response = await apiClient<unknown>('/api/v1/admin/supervisor-permissions');
  return unwrapList<unknown>(response).map(normalizeSupervisorPermission);
}

export async function grantSupervisorPermission(payload: {
  email: string;
  permission_code: AdminPermissionCode;
  initial_admin_password?: string;
}): Promise<SupervisorPermissionItem> {
  const response = await apiClient<unknown>(
    '/api/v1/admin/supervisor-permissions',
    {
      method: 'POST',
      body: JSON.stringify({
        email: payload.email.trim().toLowerCase(),
        permission_code: payload.permission_code,
        ...(payload.initial_admin_password
          ? { initial_admin_password: payload.initial_admin_password }
          : {}),
      }),
    },
  );
  return normalizeSupervisorPermission(response);
}

export async function updateSupervisorPermission(
  permissionId: number,
  isActive: boolean,
): Promise<SupervisorPermissionItem> {
  const response = await apiClient<unknown>(
    `/api/v1/admin/supervisor-permissions/${permissionId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    },
  );
  return normalizeSupervisorPermission(response);
}

export type AdminUserListItem = {
  id: number;
  email: string;
  full_name: string;
  is_active: boolean;
  is_superuser: boolean;
  has_admin_password?: boolean;
  admin_permissions?: AdminPermissionCode[];
  created_at?: string;
};

export async function listAuditLogs(): Promise<AuditLogItem[]> {
  const response = await apiClient<unknown>('/api/v1/admin/audit-logs');
  return unwrapList<unknown>(response).map(normalizeAuditLog);
}

export async function listAdminUsers(
  search?: string,
): Promise<AdminUserListItem[]> {
  const path =
    search && search.trim()
      ? `/api/v1/admin/users?search=${encodeURIComponent(search.trim())}`
      : '/api/v1/admin/users';
  const response = await apiClient<unknown>(path);
  return unwrapList<unknown>(response).map((entry) => {
    const raw = unwrapObject(entry);
    const rawPerms = raw.active_permissions ?? raw.admin_permissions;
    const perms = Array.isArray(rawPerms)
      ? rawPerms.filter((p): p is AdminPermissionCode =>
          (VALID_ADMIN_PERMISSIONS as readonly string[]).includes(String(p)),
        )
      : [];
    return {
      id: typeof raw.id === 'number' ? raw.id : 0,
      email: typeof raw.email === 'string' ? raw.email : '',
      full_name:
        typeof raw.full_name === 'string'
          ? raw.full_name
          : typeof raw.name === 'string'
            ? raw.name
            : '',
      is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
      is_superuser: Boolean(raw.is_superuser),
      has_admin_password: Boolean(raw.has_admin_password),
      admin_permissions: perms,
      created_at:
        typeof raw.created_at === 'string' ? raw.created_at : undefined,
    };
  });
}

export async function updateAdminUserStatus(
  userId: number,
  isActive: boolean,
): Promise<{ id: number; is_active: boolean }> {
  const response = await apiClient<unknown>(`/api/v1/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_active: isActive }),
  });
  const raw = unwrapObject(response);
  return {
    id: typeof raw.id === 'number' ? raw.id : userId,
    is_active:
      raw.is_active === undefined ? isActive : Boolean(raw.is_active),
  };
}

export async function setupAdminPassword(
  password: string,
): Promise<TwoFactorVerifyResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/password/setup', {
    method: 'POST',
    body: JSON.stringify({ admin_password: password }),
  });
  return extractTwoFactorAuthSession(unwrapObject(response));
}

export async function verifyAdminPassword(
  password: string,
): Promise<TwoFactorVerifyResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/password/verify', {
    method: 'POST',
    body: JSON.stringify({ admin_password: password }),
  });
  return extractTwoFactorAuthSession(unwrapObject(response));
}

export async function changeAdminPassword(payload: {
  current_admin_password: string;
  new_admin_password: string;
}): Promise<TwoFactorVerifyResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/password/change', {
    method: 'POST',
    body: JSON.stringify({
      current_admin_password: payload.current_admin_password,
      new_admin_password: payload.new_admin_password,
      current_password: payload.current_admin_password,
      new_password: payload.new_admin_password,
    }),
  });
  return extractTwoFactorAuthSession(unwrapObject(response));
}

export async function requestAdminPasswordReset(): Promise<{
  detail?: string;
  requires_totp?: boolean;
}> {
  const response = await apiClient<unknown>(
    '/api/v1/admin/password/reset/request',
    { method: 'POST' },
  );
  const raw = unwrapObject(response);
  const hasTotp =
    typeof raw.has_two_factor_enabled === 'boolean'
      ? raw.has_two_factor_enabled
      : typeof raw.requires_totp === 'boolean'
        ? raw.requires_totp
        : undefined;
  return {
    detail: typeof raw.detail === 'string' ? raw.detail : undefined,
    requires_totp: hasTotp,
  };
}

export async function confirmAdminPasswordReset(payload: {
  otp_code: string;
  totp_code?: string;
  account_password?: string;
  new_password: string;
}): Promise<TwoFactorVerifyResponse> {
  const response = await apiClient<unknown>('/api/v1/admin/password/reset', {
    method: 'POST',
    body: JSON.stringify({
      otp_code: payload.otp_code.trim(),
      ...(payload.totp_code?.trim()
        ? { totp_code: payload.totp_code.trim() }
        : {}),
      ...(payload.account_password
        ? { account_password: payload.account_password }
        : {}),
      new_password: payload.new_password,
      new_admin_password: payload.new_password,
    }),
  });
  return extractTwoFactorAuthSession(unwrapObject(response));
}

export type AdminGovernorateItem = {
  id: number;
  name: string;
  is_active: boolean;
};

export type AdminDistrictItem = {
  id: number;
  governorate_id: number;
  governorate_name?: string;
  name: string;
  is_active: boolean;
};

export async function listAdminGovernorates(): Promise<AdminGovernorateItem[]> {
  const response = await apiClient<unknown>('/api/v1/admin/governorates');
  return unwrapList<unknown>(response).map((entry) => {
    const raw = unwrapObject(entry);
    return {
      id: Number(raw.id ?? 0),
      name: String(raw.name ?? ''),
      is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
    };
  });
}

export async function createAdminGovernorate(payload: {
  name: string;
  is_active: boolean;
}): Promise<AdminGovernorateItem> {
  const response = await apiClient<unknown>('/api/v1/admin/governorates', {
    method: 'POST',
    body: JSON.stringify({
      name: payload.name.trim(),
      is_active: payload.is_active,
    }),
  });
  const raw = unwrapObject(response);
  return {
    id: Number(raw.id ?? 0),
    name: String(raw.name ?? payload.name),
    is_active:
      raw.is_active === undefined ? payload.is_active : Boolean(raw.is_active),
  };
}

export async function updateAdminGovernorate(
  id: number,
  payload: { name?: string; is_active?: boolean },
): Promise<AdminGovernorateItem> {
  const response = await apiClient<unknown>(
    `/api/v1/admin/governorates/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  const raw = unwrapObject(response);
  return {
    id: Number(raw.id ?? id),
    name: String(raw.name ?? payload.name ?? ''),
    is_active:
      raw.is_active === undefined
        ? Boolean(payload.is_active)
        : Boolean(raw.is_active),
  };
}

export async function listAdminDistricts(
  governorateId?: number,
): Promise<AdminDistrictItem[]> {
  const query =
    governorateId && governorateId > 0 ? `?governorate_id=${governorateId}` : '';
  const response = await apiClient<unknown>(`/api/v1/admin/districts${query}`);
  return unwrapList<unknown>(response).map((entry) => {
    const raw = unwrapObject(entry);
    return {
      id: Number(raw.id ?? 0),
      governorate_id: Number(raw.governorate_id ?? raw.governorate ?? 0),
      governorate_name:
        typeof raw.governorate_name === 'string'
          ? raw.governorate_name
          : undefined,
      name: String(raw.name ?? ''),
      is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
    };
  });
}

export async function createAdminDistrict(payload: {
  governorate_id: number;
  name: string;
  is_active: boolean;
}): Promise<AdminDistrictItem> {
  const response = await apiClient<unknown>('/api/v1/admin/districts', {
    method: 'POST',
    body: JSON.stringify({
      governorate_id: payload.governorate_id,
      name: payload.name.trim(),
      is_active: payload.is_active,
    }),
  });
  const raw = unwrapObject(response);
  return {
    id: Number(raw.id ?? 0),
    governorate_id: Number(raw.governorate_id ?? payload.governorate_id),
    name: String(raw.name ?? payload.name),
    is_active:
      raw.is_active === undefined ? payload.is_active : Boolean(raw.is_active),
  };
}

export async function updateAdminDistrict(
  id: number,
  payload: { governorate_id?: number; name?: string; is_active?: boolean },
): Promise<AdminDistrictItem> {
  const response = await apiClient<unknown>(`/api/v1/admin/districts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  const raw = unwrapObject(response);
  return {
    id: Number(raw.id ?? id),
    governorate_id: Number(raw.governorate_id ?? payload.governorate_id ?? 0),
    name: String(raw.name ?? payload.name ?? ''),
    is_active:
      raw.is_active === undefined
        ? Boolean(payload.is_active)
        : Boolean(raw.is_active),
  };
}


export type AdminOrderSummary = {
  id: number;
  order_number: string;
  store_name: string;
  customer_name: string;
  status: string;
  currency: 'YER' | 'SAR';
  total_amount: string;
  payment_method: string;
  created_at: string;
};

export type AdminProductSummary = {
  id: number;
  name: string;
  store_name: string;
  category_name: string;
  price: string;
  currency: 'YER' | 'SAR';
  quantity: number;
  availability_status: string;
  is_active: boolean;
  likes_count: number;
};

export type AdminOfferSummary = {
  id: number;
  title: string;
  store_name: string;
  original_price: string;
  discount_price: string;
  currency: 'YER' | 'SAR';
  status: string;
  ends_at: string;
};

export type AdminStoreEmployeeSummary = {
  id: number;
  store_name: string;
  user_name: string;
  user_email: string;
  employment_status: string;
  permissions: string[];
};

export async function listAdminOrders(params?: {
  status?: string;
  currency?: string;
}): Promise<AdminOrderSummary[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.currency) qs.set('currency', params.currency);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  try {
    const response = await apiClient<unknown>(`/api/v1/admin/orders${suffix}`);
    return unwrapList<unknown>(response).map((entry) => {
      const raw = unwrapObject(entry);
      return {
        id: Number(raw.id ?? 0),
        order_number: String(raw.order_number ?? `#${raw.id ?? ''}`),
        store_name: String(raw.store_name ?? 'متجر'),
        customer_name: String(raw.customer_name ?? raw.recipient_name ?? 'عميل'),
        status: String(raw.status ?? 'pending'),
        currency: raw.currency === 'SAR' ? 'SAR' : 'YER',
        total_amount: String(raw.total_amount ?? '0'),
        payment_method: String(raw.payment_method ?? 'cash_on_delivery'),
        created_at: String(raw.created_at ?? ''),
      };
    });
  } catch {
    return [];
  }
}

export async function listAdminProducts(
  search?: string,
): Promise<AdminProductSummary[]> {
  const suffix = search?.trim()
    ? `?search=${encodeURIComponent(search.trim())}`
    : '';
  const parseList = (res: unknown): AdminProductSummary[] =>
    unwrapList<unknown>(res).map((entry) => {
      const raw = unwrapObject(entry);
      return {
        id: Number(raw.id ?? 0),
        name: String(raw.name ?? 'منتج'),
        store_name: String(raw.store_name ?? 'متجر'),
        category_name: String(raw.category_name ?? 'عام'),
        price: String(raw.price ?? '0'),
        currency: raw.currency === 'SAR' ? 'SAR' : 'YER',
        quantity: Number(raw.quantity ?? 0) || 0,
        availability_status: String(raw.availability_status ?? 'active'),
        is_active: raw.is_active !== false,
        likes_count: Number(raw.likes_count ?? 0) || 0,
      };
    });
  try {
    return parseList(await apiClient<unknown>(`/api/v1/admin/products${suffix}`));
  } catch {
    try {
      return parseList(await apiClient<unknown>(`/api/v1/products${suffix}`));
    } catch {
      return [];
    }
  }
}

export async function listAdminOffers(): Promise<AdminOfferSummary[]> {
  const parseList = (res: unknown): AdminOfferSummary[] =>
    unwrapList<unknown>(res).map((entry) => {
      const raw = unwrapObject(entry);
      return {
        id: Number(raw.id ?? 0),
        title: String(raw.title ?? raw.product_name ?? 'عرض ترويجي'),
        store_name: String(raw.store_name ?? 'متجر'),
        original_price: String(raw.original_price ?? '0'),
        discount_price: String(raw.discount_price ?? '0'),
        currency: raw.currency === 'SAR' ? 'SAR' : 'YER',
        status: String(raw.status ?? 'active'),
        ends_at: String(raw.ends_at ?? ''),
      };
    });
  try {
    return parseList(await apiClient<unknown>('/api/v1/admin/offers'));
  } catch {
    try {
      return parseList(await apiClient<unknown>('/api/v1/offers'));
    } catch {
      return [];
    }
  }
}

export async function listAdminStoreEmployees(): Promise<
  AdminStoreEmployeeSummary[]
> {
  try {
    const response = await apiClient<unknown>('/api/v1/admin/store-employees');
    return unwrapList<unknown>(response).map((entry) => {
      const raw = unwrapObject(entry);
      return {
        id: Number(raw.id ?? 0),
        store_name: String(raw.store_name ?? 'متجر'),
        user_name: String(raw.user_name ?? raw.full_name ?? 'موظف'),
        user_email: String(raw.user_email ?? raw.email ?? ''),
        employment_status: String(raw.employment_status ?? 'active'),
        permissions: Array.isArray(raw.permissions)
          ? raw.permissions.map(String)
          : [],
      };
    });
  } catch {
    return [];
  }
}

export async function sendAdminNotice(payload: {
  user_id?: number;
  store_id?: number;
  title: string;
  body: string;
  context?: 'support' | 'verification' | 'general';
}): Promise<void> {
  await apiClient<unknown>('/api/v1/admin/notifications/send', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      notification_type: 'admin_notice',
    }),
  });
}
