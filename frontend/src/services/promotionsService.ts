import { ApiClientError, apiClient } from '../api/apiClient';
import type { Product } from '../types/catalog';
import type { Currency, PaginatedResponse } from '../types/common';
import type {
  CampaignProduct,
  Offer,
  OfferStatus,
  SeasonalCampaign,
  SeasonalCampaignStatus,
} from '../types/promotions';

export type ListOffersParams = {
  page?: number;
  store_id?: number;
  category_id?: number;
  governorate_id?: number;
  district_id?: number;
  currency?: Currency;
  status?: OfferStatus;
  search?: string;
};

export type OfferWritePayload = {
  product_id: number;
  title: string;
  description?: string;
  original_price: string;
  discount_price: string;
  currency: Currency;
  quantity_limit?: number | null;
  starts_at: string;
  ends_at: string;
  status?: OfferStatus;
};

export type CampaignWritePayload = {
  name: string;
  description?: string;
  starts_at: string;
  ends_at: string;
  primary_color: string;
  secondary_color: string;
  card_color: string;
  text_color: string;
  status?: SeasonalCampaignStatus;
  page_banner_image?: File | null;
  home_banner_image?: File | null;
};

function buildQuery(
  params: Record<string, string | number | boolean | undefined>,
): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      qs.set(key, String(value));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

function normalizePaginated<T>(
  data: PaginatedResponse<T> | T[],
): PaginatedResponse<T> {
  if (Array.isArray(data)) {
    return {
      count: data.length,
      next: null,
      previous: null,
      results: data,
    };
  }
  return {
    count: typeof data.count === 'number' ? data.count : data.results.length,
    next: data.next ?? null,
    previous: data.previous ?? null,
    results: Array.isArray(data.results) ? data.results : [],
  };
}

export async function listPublicOffers(
  params: ListOffersParams = {},
): Promise<PaginatedResponse<Offer>> {
  const query = buildQuery({
    page: params.page,
    store_id: params.store_id,
    category_id: params.category_id,
    governorate_id: params.governorate_id,
    district_id: params.district_id,
    currency: params.currency,
    search: params.search?.trim() || undefined,
  });
  try {
    const data = await apiClient<PaginatedResponse<Offer> | Offer[]>(
      `/api/v1/offers${query}`,
    );
    return normalizePaginated(data);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) {
      return { count: 0, next: null, previous: null, results: [] };
    }
    throw error;
  }
}

export async function listMyOffers(
  params: ListOffersParams = {},
): Promise<PaginatedResponse<Offer>> {
  const query = buildQuery({
    page: params.page,
    store_id: params.store_id,
    status: params.status,
    search: params.search?.trim() || undefined,
  });
  const data = await apiClient<PaginatedResponse<Offer> | Offer[]>(
    `/api/v1/offers/my${query}`,
  );
  return normalizePaginated(data);
}

export async function createOffer(payload: OfferWritePayload): Promise<Offer> {
  return apiClient<Offer>('/api/v1/offers/my', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateOffer(
  offerId: number,
  payload: Partial<OfferWritePayload>,
): Promise<Offer> {
  return apiClient<Offer>(`/api/v1/offers/my/${offerId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function cancelOffer(offerId: number): Promise<void> {
  await apiClient<unknown>(`/api/v1/offers/my/${offerId}`, {
    method: 'DELETE',
  });
}

export async function getActiveCampaign(): Promise<SeasonalCampaign | null> {
  try {
    return await apiClient<SeasonalCampaign>('/api/v1/campaigns/active');
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function listCampaignProducts(
  campaignId?: number,
): Promise<PaginatedResponse<Product>> {
  const path = campaignId
    ? `/api/v1/campaigns/${campaignId}/products`
    : '/api/v1/campaigns/active/products';
  try {
    const data = await apiClient<PaginatedResponse<Product> | Product[]>(path);
    return normalizePaginated(data);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) {
      return { count: 0, next: null, previous: null, results: [] };
    }
    throw error;
  }
}

export async function addProductToActiveCampaign(
  productId: number,
  campaignId?: number,
): Promise<CampaignProduct> {
  const path = campaignId
    ? `/api/v1/campaigns/${campaignId}/products`
    : '/api/v1/campaigns/active/products';
  return apiClient<CampaignProduct>(path, {
    method: 'POST',
    body: JSON.stringify({ product_id: productId }),
  });
}

export async function removeProductFromActiveCampaign(
  productId: number,
  campaignId?: number,
): Promise<void> {
  const path = campaignId
    ? `/api/v1/campaigns/${campaignId}/products/${productId}`
    : `/api/v1/campaigns/active/products/${productId}`;
  await apiClient<unknown>(path, { method: 'DELETE' });
}

export async function listAdminCampaigns(params: {
  status?: SeasonalCampaignStatus;
  search?: string;
} = {}): Promise<PaginatedResponse<SeasonalCampaign>> {
  const query = buildQuery({
    status: params.status,
    search: params.search?.trim() || undefined,
  });
  const data = await apiClient<
    PaginatedResponse<SeasonalCampaign> | SeasonalCampaign[]
  >(`/api/v1/admin/campaigns${query}`);
  return normalizePaginated(data);
}

function buildCampaignFormData(payload: Partial<CampaignWritePayload>): FormData {
  const formData = new FormData();
  if (payload.name !== undefined) formData.append('name', payload.name.trim());
  if (payload.description !== undefined)
    formData.append('description', payload.description.trim());
  if (payload.starts_at !== undefined)
    formData.append('starts_at', payload.starts_at);
  if (payload.ends_at !== undefined) formData.append('ends_at', payload.ends_at);
  if (payload.primary_color !== undefined)
    formData.append('primary_color', payload.primary_color);
  if (payload.secondary_color !== undefined)
    formData.append('secondary_color', payload.secondary_color);
  if (payload.card_color !== undefined)
    formData.append('card_color', payload.card_color);
  if (payload.text_color !== undefined)
    formData.append('text_color', payload.text_color);
  if (payload.status !== undefined) formData.append('status', payload.status);
  if (payload.page_banner_image instanceof File) {
    formData.append('page_banner_image', payload.page_banner_image);
  }
  if (payload.home_banner_image instanceof File) {
    formData.append('home_banner_image', payload.home_banner_image);
  }
  return formData;
}

export async function createCampaign(
  payload: CampaignWritePayload,
): Promise<SeasonalCampaign> {
  return apiClient<SeasonalCampaign>('/api/v1/admin/campaigns', {
    method: 'POST',
    body: buildCampaignFormData(payload),
  });
}

export async function updateCampaign(
  campaignId: number,
  payload: Partial<CampaignWritePayload>,
): Promise<SeasonalCampaign> {
  const hasFiles =
    payload.page_banner_image instanceof File ||
    payload.home_banner_image instanceof File;

  if (hasFiles) {
    return apiClient<SeasonalCampaign>(`/api/v1/admin/campaigns/${campaignId}`, {
      method: 'PATCH',
      body: buildCampaignFormData(payload),
    });
  }

  return apiClient<SeasonalCampaign>(`/api/v1/admin/campaigns/${campaignId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}
