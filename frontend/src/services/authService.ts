import { apiClient } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import type { EmployeeStoreAccess, SessionUser } from '../app/authContext';
import type { AdminPermissionCode } from '../types/auth';
import type {
  StoreEmployeePermission,
  StoreEmployeeStatus,
  StoreStatus,
} from '../types/stores';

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

const VALID_EMPLOYEE_STATUSES: readonly StoreEmployeeStatus[] = [
  'pending',
  'active',
  'suspended',
  'ended',
  'rejected',
];

const VALID_STORE_EMPLOYEE_PERMISSIONS: readonly StoreEmployeePermission[] = [
  'manage_products',
  'manage_orders',
  'reply_to_conversations',
  'view_notifications',
  'view_analytics',
  'manage_campaign_products',
];

export type RegisterRequest = {
  email: string;
  full_name: string;
  password: string;
  district_id: number;
  username?: string;
};

export type LoginRequest = {
  email: string;
  password: string;
};

export type UpdateMeRequest = {
  full_name?: string;
  district_id?: number;
  username?: string | null;
};

export type PublicUserProfile = {
  id: number;
  full_name: string;
  username?: string | null;
  governorate_name?: string | null;
  district_name?: string | null;
  account_role: string;
  date_joined?: string | null;
};

export type OwnedStoreSummary = {
  id: number;
  name?: string;
  status?: StoreStatus;
};

export type AuthMeProfile = {
  id: number;
  email: string;
  username?: string;
  fullName: string;
  districtId: number;
  districtName?: string;
  governorateId?: number;
  governorateName?: string;
  isActive: boolean;
  isVerified: boolean;
  hasTwoFactorEnabled: boolean;
  hasAdminPassword: boolean;
  mustChangeAdminPassword: boolean;
  lastLogin?: string | null;
  createdAt?: string;
  updatedAt?: string;
  ownedStores: OwnedStoreSummary[];
  sessionUser: SessionUser;
};

export type AuthResult = {
  accessToken: string | null;
  refreshToken: string | null;
  me: AuthMeProfile | null;
};

type RawEmployeeStore = {
  store_id?: unknown;
  storeId?: unknown;
  store_name?: unknown;
  storeName?: unknown;
  permissions?: unknown;
  employment_status?: unknown;
};

type RawOwnedStore = {
  id?: unknown;
  name?: unknown;
  status?: unknown;
};

type RawAuthMe = {
  id?: unknown;
  email?: unknown;
  full_name?: unknown;
  fullName?: unknown;
  name?: unknown;
  district_id?: unknown;
  districtId?: unknown;
  district_name?: unknown;
  governorate_id?: unknown;
  governorate_name?: unknown;
  district?: {
    id?: unknown;
    name?: unknown;
    governorate_id?: unknown;
    governorate_name?: unknown;
    governorate?: {
      id?: unknown;
      name?: unknown;
    };
  };
  is_active?: unknown;
  is_verified?: unknown;
  is_superuser?: unknown;
  isSuperuser?: unknown;
  admin_permissions?: unknown;
  adminPermissions?: unknown;
  owned_store_ids?: unknown;
  ownedStoreIds?: unknown;
  owned_stores?: unknown;
  employee_stores?: unknown;
  employeeStores?: unknown;
  admin_two_factor_verified?: unknown;
  adminTwoFactorVerified?: unknown;
  admin_password_verified?: unknown;
  adminPasswordVerified?: unknown;
  has_admin_password?: unknown;
  hasAdminPassword?: unknown;
  must_change_admin_password?: unknown;
  mustChangeAdminPassword?: unknown;
  has_two_factor_enabled?: unknown;
  hasTwoFactorEnabled?: unknown;
  last_login?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
};

type RawAuthTokenResponse = {
  access?: unknown;
  access_token?: unknown;
  refresh?: unknown;
  refresh_token?: unknown;
  user?: RawAuthMe;
};

function unwrapDataPayload<T>(payload: unknown): T {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'data' in payload &&
    typeof (payload as { data?: unknown }).data === 'object' &&
    (payload as { data?: unknown }).data !== null
  ) {
    return (payload as { data: T }).data;
  }

  return payload as T;
}

function toNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(
    (item): item is number => typeof item === 'number' && Number.isInteger(item),
  );
}

function isAdminPermissionCode(value: unknown): value is AdminPermissionCode {
  return (
    typeof value === 'string' &&
    (VALID_ADMIN_PERMISSIONS as readonly string[]).includes(value)
  );
}

function isStoreEmployeePermission(
  value: unknown,
): value is StoreEmployeePermission {
  return (
    typeof value === 'string' &&
    (VALID_STORE_EMPLOYEE_PERMISSIONS as readonly string[]).includes(value)
  );
}

function normalizeEmployeeStores(value: unknown): EmployeeStoreAccess[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const stores: EmployeeStoreAccess[] = [];

  for (const item of value) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }

    const raw = item as RawEmployeeStore;
    if (
      typeof raw.employment_status === 'string' &&
      raw.employment_status !== 'active'
    ) {
      continue;
    }

    const storeId =
      typeof raw.store_id === 'number'
        ? raw.store_id
        : typeof raw.storeId === 'number'
          ? raw.storeId
          : null;

    if (storeId === null || !Number.isInteger(storeId)) {
      continue;
    }

    const storeName =
      typeof raw.store_name === 'string'
        ? raw.store_name
        : typeof raw.storeName === 'string'
          ? raw.storeName
          : undefined;

    const employmentStatus =
      typeof raw.employment_status === 'string' &&
      (VALID_EMPLOYEE_STATUSES as readonly string[]).includes(
        raw.employment_status,
      )
        ? (raw.employment_status as StoreEmployeeStatus)
        : undefined;

    const permissions = Array.isArray(raw.permissions)
      ? raw.permissions.filter(isStoreEmployeePermission)
      : [];

    stores.push({
      storeId,
      ...(storeName ? { storeName } : {}),
      ...(employmentStatus ? { employmentStatus } : {}),
      permissions,
    });
  }

  return stores;
}

function normalizeOwnedStores(raw: RawAuthMe): OwnedStoreSummary[] {
  if (Array.isArray(raw.owned_stores)) {
    const parsed: OwnedStoreSummary[] = [];
    for (const item of raw.owned_stores) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const store = item as RawOwnedStore;
      if (typeof store.id !== 'number' || !Number.isInteger(store.id)) {
        continue;
      }
      parsed.push({
        id: store.id,
        name: typeof store.name === 'string' ? store.name : undefined,
        status:
          typeof store.status === 'string'
            ? (store.status as StoreStatus)
            : undefined,
      });
    }
    return parsed;
  }

  const ids = toNumberArray(raw.owned_store_ids ?? raw.ownedStoreIds);
  return ids.map((id) => ({ id }));
}

export function mapAuthMeToProfile(payload: unknown): AuthMeProfile {
  const raw = unwrapDataPayload<RawAuthMe>(payload);

  if (typeof raw?.id !== 'number') {
    throw new Error('استجابة بيانات المستخدم غير صالحة');
  }

  const fullName =
    typeof raw.full_name === 'string'
      ? raw.full_name
      : typeof raw.fullName === 'string'
        ? raw.fullName
        : typeof raw.name === 'string'
          ? raw.name
          : '';

  const districtId =
    typeof raw.district_id === 'number'
      ? raw.district_id
      : typeof raw.districtId === 'number'
        ? raw.districtId
        : typeof raw.district?.id === 'number'
          ? raw.district.id
          : 0;

  const districtName =
    typeof raw.district_name === 'string'
      ? raw.district_name
      : typeof raw.district?.name === 'string'
        ? raw.district.name
        : undefined;

  const governorateId =
    typeof raw.governorate_id === 'number'
      ? raw.governorate_id
      : typeof raw.district?.governorate_id === 'number'
        ? raw.district.governorate_id
        : typeof raw.district?.governorate?.id === 'number'
          ? raw.district.governorate.id
          : undefined;

  const governorateName =
    typeof raw.governorate_name === 'string'
      ? raw.governorate_name
      : typeof raw.district?.governorate_name === 'string'
        ? raw.district.governorate_name
        : typeof raw.district?.governorate?.name === 'string'
          ? raw.district.governorate.name
          : undefined;

  const rawAdminPermissions = raw.admin_permissions ?? raw.adminPermissions;
  const adminPermissions = Array.isArray(rawAdminPermissions)
    ? rawAdminPermissions.filter(isAdminPermissionCode)
    : [];

  const ownedStores = normalizeOwnedStores(raw);
  const ownedStoreIds = ownedStores.map((store) => store.id);
  const employeeStores = normalizeEmployeeStores(
    raw.employee_stores ?? raw.employeeStores,
  );

  const isSuperuser = Boolean(raw.is_superuser ?? raw.isSuperuser);
  const adminTwoFactorVerified = Boolean(
    raw.admin_two_factor_verified ?? raw.adminTwoFactorVerified,
  );
  const adminPasswordVerified = Boolean(
    raw.admin_password_verified ??
      raw.adminPasswordVerified ??
      adminTwoFactorVerified,
  );
  const hasAdminPassword = Boolean(
    raw.has_admin_password ?? raw.hasAdminPassword,
  );
  const mustChangeAdminPassword = Boolean(
    raw.must_change_admin_password ?? raw.mustChangeAdminPassword,
  );
  const hasTwoFactorEnabled = Boolean(
    raw.has_two_factor_enabled ?? raw.hasTwoFactorEnabled,
  );

  const sessionUser: SessionUser = {
    id: raw.id,
    name: fullName,
    isSuperuser,
    adminPermissions,
    ownedStoreIds,
    employeeStores,
    adminTwoFactorVerified,
    adminPasswordVerified,
    hasAdminPassword,
    mustChangeAdminPassword,
  };

  return {
    id: raw.id,
    email: typeof raw.email === 'string' ? raw.email : '',
    fullName,
    districtId,
    districtName,
    governorateId,
    governorateName,
    isActive: raw.is_active === undefined ? true : Boolean(raw.is_active),
    isVerified: Boolean(raw.is_verified),
    hasTwoFactorEnabled,
    hasAdminPassword,
    mustChangeAdminPassword,
    lastLogin:
      typeof raw.last_login === 'string'
        ? raw.last_login
        : raw.last_login === null
          ? null
          : undefined,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updatedAt: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
    ownedStores,
    sessionUser,
  };
}

function normalizeAuthResult(payload: unknown): AuthResult {
  const raw = unwrapDataPayload<RawAuthTokenResponse>(payload);

  const accessToken =
    typeof raw?.access === 'string'
      ? raw.access
      : typeof raw?.access_token === 'string'
        ? raw.access_token
        : null;

  const refreshToken =
    typeof raw?.refresh === 'string'
      ? raw.refresh
      : typeof raw?.refresh_token === 'string'
        ? raw.refresh_token
        : null;

  if (accessToken) {
    tokenStorage.setAccess(accessToken);
  }

  if (refreshToken) {
    tokenStorage.setRefresh(refreshToken);
  }

  const me =
    raw?.user && typeof raw.user.id === 'number'
      ? mapAuthMeToProfile(raw.user)
      : 'id' in (raw ?? {}) && typeof (raw as RawAuthMe).id === 'number'
        ? mapAuthMeToProfile(raw)
        : null;

  return {
    accessToken,
    refreshToken,
    me,
  };
}

export async function register(payload: RegisterRequest): Promise<AuthResult> {
  const response = await apiClient<unknown>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      full_name: payload.full_name.trim(),
      password: payload.password,
      district_id: payload.district_id,
    }),
  });

  return normalizeAuthResult(response);
}

export async function login(payload: LoginRequest): Promise<AuthResult> {
  const response = await apiClient<unknown>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    }),
  });

  return normalizeAuthResult(response);
}

export async function getMe(): Promise<AuthMeProfile> {
  const response = await apiClient<unknown>('/api/v1/auth/me');
  return mapAuthMeToProfile(response);
}

export async function updateMe(
  payload: UpdateMeRequest,
): Promise<AuthMeProfile> {
  const body: UpdateMeRequest = {};

  if (payload.full_name !== undefined) {
    body.full_name = payload.full_name.trim();
  }

  if (payload.district_id !== undefined) {
    body.district_id = payload.district_id;
  }

  if (payload.username !== undefined) {
    body.username =
      payload.username === null
        ? null
        : payload.username.trim().replace(/^@/, '') || null;
  }

  const response = await apiClient<unknown>('/api/v1/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });

  return mapAuthMeToProfile(response);
}

export function logout(): void {
  tokenStorage.clear();
}

export type GoogleAuthResponse =
  | {
      requires_district: true;
      email: string;
      full_name: string;
    }
  | ({
      requires_district?: false;
    } & AuthResult);

export async function googleAuth(payload: {
  id_token: string;
  district_id?: number;
}): Promise<GoogleAuthResponse> {
  const response = await apiClient<unknown>('/api/v1/auth/google', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const raw = unwrapDataPayload<Record<string, unknown>>(response);
  if (raw?.requires_district) {
    return {
      requires_district: true,
      email: typeof raw.email === 'string' ? raw.email : '',
      full_name: typeof raw.full_name === 'string' ? raw.full_name : '',
    };
  }
  return {
    requires_district: false,
    ...normalizeAuthResult(response),
  };
}

export async function getGoogleAuthConfig(): Promise<{
  client_id: string;
  enabled: boolean;
}> {
  const response = await apiClient<unknown>('/api/v1/auth/google/config');
  const raw = unwrapDataPayload<Record<string, unknown>>(response);
  const clientId =
    typeof raw?.client_id === 'string'
      ? raw.client_id.trim()
      : typeof raw?.google_client_id === 'string'
        ? raw.google_client_id.trim()
        : '';
  return {
    client_id: clientId,
    enabled: Boolean(raw?.enabled ?? clientId.length > 0),
  };
}

export async function requestPasswordReset(email: string): Promise<void> {
  await apiClient<unknown>('/api/v1/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
}

export async function confirmPasswordReset(payload: {
  email: string;
  otp_code: string;
  new_password: string;
  totp_code?: string;
}): Promise<void> {
  await apiClient<unknown>('/api/v1/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({
      email: payload.email.trim().toLowerCase(),
      otp_code: payload.otp_code.trim(),
      new_password: payload.new_password,
      ...(payload.totp_code?.trim()
        ? { totp_code: payload.totp_code.trim() }
        : {}),
    }),
  });
}

export async function changePassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<void> {
  await apiClient<unknown>('/api/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getPublicUserProfile(
  identifier: string,
): Promise<PublicUserProfile> {
  const response = await apiClient<unknown>(
    `/api/v1/users/${encodeURIComponent(identifier)}`,
  );
  const raw = unwrapDataPayload<Record<string, unknown>>(response);
  return {
    id: Number(raw?.id ?? 0),
    full_name: String(raw?.full_name ?? raw?.name ?? 'مستخدم نتاج'),
    username: typeof raw?.username === 'string' ? raw.username : null,
    governorate_name:
      typeof raw?.governorate_name === 'string' ? raw.governorate_name : null,
    district_name:
      typeof raw?.district_name === 'string' ? raw.district_name : null,
    account_role: String(raw?.account_role ?? raw?.role ?? 'customer'),
    date_joined:
      typeof raw?.date_joined === 'string'
        ? raw.date_joined
        : typeof raw?.created_at === 'string'
          ? raw.created_at
          : null,
  };
}