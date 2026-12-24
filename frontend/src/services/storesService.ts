import { apiClient } from '../api/apiClient';
import type { PaginatedResponse } from '../types/common';
import type { Store, StoreStatus } from '../types/stores';

export type StoreDetails = Store & {
  district_name?: string;
  governorate_id?: number;
  governorate_name?: string;
  owner_name?: string;
  likes_count?: number;
  followers_count?: number;
  pending_reports_count?: number;
  has_report_alert?: boolean;
};

export type ListStoresParams = {
  page?: number;
  search?: string;
  district_id?: number;
  governorate_id?: number;
};

export type CreateStorePayload = {
  name: string;
  username?: string;
  description?: string;
  district_id: number;
  address?: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  show_on_map?: boolean;
  logo?: File | null;
  cover_image?: File | null;
};

export type UpdateStorePayload = Partial<CreateStorePayload> & {
  is_active?: boolean;
};

type RawStoreRecord = {
  id?: unknown;
  owner_id?: unknown;
  owner?: unknown;
  owner_name?: unknown;
  name?: unknown;
  username?: unknown;
  description?: unknown;
  logo?: unknown;
  cover_image?: unknown;
  share_path?: unknown;
  is_verified_store?: unknown;
  has_bank_transfer?: unknown;
  accepted_payment_methods?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  show_on_map?: unknown;
  district_id?: unknown;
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
  address?: unknown;
  status?: unknown;
  is_active?: unknown;
  followers_count?: unknown;
  likes_count?: unknown;
  pending_reports_count?: unknown;
  has_report_alert?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
};

const STORE_STATUSES: readonly StoreStatus[] = [
  'pending',
  'approved',
  'rejected',
  'suspended',
];

function unwrapObjectPayload<T>(payload: unknown): T {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'data' in payload &&
    typeof (payload as { data?: unknown }).data === 'object' &&
    (payload as { data?: unknown }).data !== null &&
    !Array.isArray((payload as { data?: unknown }).data)
  ) {
    return (payload as { data: T }).data;
  }

  return payload as T;
}

function normalizeStore(rawInput: unknown): StoreDetails {
  const raw = unwrapObjectPayload<RawStoreRecord>(rawInput);

  if (typeof raw?.id !== 'number') {
    throw new Error('استجابة بيانات المتجر غير صالحة');
  }

  const ownerId =
    typeof raw.owner_id === 'number'
      ? raw.owner_id
      : typeof raw.owner === 'number'
        ? raw.owner
        : 0;

  const districtId =
    typeof raw.district_id === 'number'
      ? raw.district_id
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

  const statusValue =
    typeof raw.status === 'string' &&
    (STORE_STATUSES as readonly string[]).includes(raw.status)
      ? (raw.status as StoreStatus)
      : 'pending';

  return {
    id: raw.id,
    owner_id: ownerId,
    owner_name: typeof raw.owner_name === 'string' ? raw.owner_name : undefined,
    name: typeof raw.name === 'string' ? raw.name : '',
    username: typeof raw.username === 'string' && raw.username ? raw.username : null,
    description: typeof raw.description === 'string' ? raw.description : null,
    logo: typeof raw.logo === 'string' && raw.logo ? raw.logo : null,
    cover_image:
      typeof raw.cover_image === 'string' && raw.cover_image
        ? raw.cover_image
        : null,
    district_id: districtId,
    district_name: districtName,
    governorate_id: governorateId,
    governorate_name: governorateName,
    address: typeof raw.address === 'string' ? raw.address : null,
    latitude:
      typeof raw.latitude === 'string'
        ? raw.latitude
        : typeof raw.latitude === 'number'
          ? String(raw.latitude)
          : null,
    longitude:
      typeof raw.longitude === 'string'
        ? raw.longitude
        : typeof raw.longitude === 'number'
          ? String(raw.longitude)
          : null,
    show_on_map: Boolean(raw.show_on_map),
    share_path: typeof raw.share_path === 'string' ? raw.share_path : undefined,
    is_verified_store: Boolean(raw.is_verified_store),
    has_bank_transfer: Boolean(raw.has_bank_transfer),
    followers_count:
      typeof raw.followers_count === 'number' ? raw.followers_count : undefined,
    likes_count:
      typeof raw.likes_count === 'number' ? raw.likes_count : undefined,
    pending_reports_count:
      typeof raw.pending_reports_count === 'number'
        ? raw.pending_reports_count
        : undefined,
    has_report_alert:
      typeof raw.has_report_alert === 'boolean'
        ? raw.has_report_alert
        : undefined,
    accepted_payment_methods: Array.isArray(raw.accepted_payment_methods)
      ? raw.accepted_payment_methods.filter(
          (item): item is string => typeof item === 'string',
        )
      : undefined,
    status: statusValue,
    is_active: raw.is_active === undefined ? true : Boolean(raw.is_active),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

function buildStoreRequestBody(payload: UpdateStorePayload): BodyInit {
  const hasFiles = Boolean(payload.logo || payload.cover_image);

  if (hasFiles) {
    const formData = new FormData();

    if (payload.name !== undefined) {
      formData.append('name', payload.name.trim());
    }
    if (payload.username !== undefined) {
      const normalized = payload.username.trim().replace(/^@+/, '').toLowerCase();
      formData.append('username', normalized);
    }
    if (payload.description !== undefined) {
      formData.append('description', payload.description.trim());
    }
    if (payload.district_id !== undefined) {
      formData.append('district_id', String(payload.district_id));
    }
    if (payload.address !== undefined) {
      formData.append('address', payload.address.trim());
    }
    if (payload.show_on_map !== undefined) {
      formData.append('show_on_map', String(payload.show_on_map));
    }
    if (payload.latitude !== undefined && payload.latitude !== null && String(payload.latitude).trim() !== '') {
      formData.append('latitude', String(payload.latitude).trim());
    }
    if (payload.longitude !== undefined && payload.longitude !== null && String(payload.longitude).trim() !== '') {
      formData.append('longitude', String(payload.longitude).trim());
    }
    if (payload.is_active !== undefined) {
      formData.append('is_active', String(payload.is_active));
    }
    if (payload.logo) {
      formData.append('logo', payload.logo);
    }
    if (payload.cover_image) {
      formData.append('cover_image', payload.cover_image);
    }

    return formData;
  }

  const jsonBody: Record<string, unknown> = {};
  if (payload.name !== undefined) {
    jsonBody.name = payload.name.trim();
  }
  if (payload.username !== undefined) {
    const normalized = payload.username.trim().replace(/^@+/, '').toLowerCase();
    jsonBody.username = normalized || null;
  }
  if (payload.description !== undefined) {
    jsonBody.description = payload.description.trim();
  }
  if (payload.district_id !== undefined) {
    jsonBody.district_id = payload.district_id;
  }
  if (payload.address !== undefined) {
    jsonBody.address = payload.address.trim();
  }
  if (payload.show_on_map !== undefined) {
    jsonBody.show_on_map = payload.show_on_map;
  }
  if (payload.latitude !== undefined) {
    const trimmedLat = payload.latitude === null ? '' : String(payload.latitude).trim();
    jsonBody.latitude = trimmedLat || null;
  }
  if (payload.longitude !== undefined) {
    const trimmedLon = payload.longitude === null ? '' : String(payload.longitude).trim();
    jsonBody.longitude = trimmedLon || null;
  }
  if (payload.is_active !== undefined) {
    jsonBody.is_active = payload.is_active;
  }

  return JSON.stringify(jsonBody);
}

export async function listStores(
  params: ListStoresParams = {},
): Promise<PaginatedResponse<StoreDetails>> {
  const searchParams = new URLSearchParams();

  if (params.page && params.page > 0) {
    searchParams.set('page', String(params.page));
  }
  if (params.search && params.search.trim()) {
    searchParams.set('search', params.search.trim());
  }
  if (params.district_id && params.district_id > 0) {
    searchParams.set('district_id', String(params.district_id));
  }
  if (params.governorate_id && params.governorate_id > 0) {
    searchParams.set('governorate_id', String(params.governorate_id));
  }

  const query = searchParams.toString();
  const path = query ? `/api/v1/stores?${query}` : '/api/v1/stores';
  const response = await apiClient<unknown>(path);

  if (Array.isArray(response)) {
    const results = response.map((item) => normalizeStore(item));
    return {
      count: results.length,
      next: null,
      previous: null,
      results,
    };
  }

  const paginated = unwrapObjectPayload<PaginatedResponse<unknown>>(response);
  const rawResults = Array.isArray(paginated?.results) ? paginated.results : [];

  return {
    count:
      typeof paginated?.count === 'number'
        ? paginated.count
        : rawResults.length,
    next: typeof paginated?.next === 'string' ? paginated.next : null,
    previous:
      typeof paginated?.previous === 'string' ? paginated.previous : null,
    results: rawResults.map((item) => normalizeStore(item)),
  };
}
export async function getMyStores(): Promise<StoreDetails[]> {
  const response = await apiClient<unknown>('/api/v1/stores/my');

  if (Array.isArray(response)) {
    return response.map((item) => normalizeStore(item));
  }

  const paginated = unwrapObjectPayload<PaginatedResponse<unknown>>(response);
  const rawResults = Array.isArray(paginated?.results) ? paginated.results : [];
  return rawResults.map((item) => normalizeStore(item));
}

export async function listMapStores(): Promise<StoreDetails[]> {
  const response = await apiClient<unknown>('/api/v1/stores/map');

  if (Array.isArray(response)) {
    return response.map((item) => normalizeStore(item));
  }

  const paginated = unwrapObjectPayload<PaginatedResponse<unknown>>(response);
  const rawResults = Array.isArray(paginated?.results) ? paginated.results : [];
  return rawResults.map((item) => normalizeStore(item));
}
export async function getStoreById(
  storeIdOrUsername: number | string,
): Promise<StoreDetails> {
  if (typeof storeIdOrUsername === 'number') {
    if (!Number.isInteger(storeIdOrUsername) || storeIdOrUsername <= 0) {
      throw new Error('معرّف المتجر غير صالح');
    }
    const response = await apiClient<unknown>(
      `/api/v1/stores/${storeIdOrUsername}`,
    );
    return normalizeStore(response);
  }

  const trimmed = storeIdOrUsername.trim();
  if (!trimmed) {
    throw new Error('معرّف المتجر غير صالح');
  }
  const response = await apiClient<unknown>(
    `/api/v1/stores/${encodeURIComponent(trimmed)}`,
  );
  return normalizeStore(response);
}

export async function createStore(
  payload: CreateStorePayload,
): Promise<StoreDetails> {
  const response = await apiClient<unknown>('/api/v1/stores', {
    method: 'POST',
    body: buildStoreRequestBody(payload),
  });

  return normalizeStore(response);
}

export async function updateStore(
  storeId: number,
  payload: UpdateStorePayload,
): Promise<StoreDetails> {
  if (!Number.isInteger(storeId) || storeId <= 0) {
    throw new Error('معرّف المتجر غير صالح');
  }

  const response = await apiClient<unknown>(`/api/v1/stores/${storeId}`, {
    method: 'PATCH',
    body: buildStoreRequestBody(payload),
  });

  return normalizeStore(response);
}