import { apiClient } from '../api/apiClient';
import type { Product } from '../types/catalog';
import type { PaginatedResponse } from '../types/common';
import type {
  FavoritesSyncResponse,
  FavoriteToggleResponse,
  ProductComment,
  ProductLikeResponse,
  ProductReport,
  ProductReportReason,
  ProductReportStatus,
  StoreFollowResponse,
} from '../types/interactions';
import type { StoreDetails } from './storesService';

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

export async function listFavorites(
  page?: number,
): Promise<PaginatedResponse<Product>> {
  const path = page ? `/api/v1/favorites?page=${page}` : '/api/v1/favorites';
  const data = await apiClient<PaginatedResponse<Product> | Product[]>(path);
  return normalizePaginated(data);
}

export async function addFavorite(
  productId: number,
): Promise<FavoriteToggleResponse> {
  return apiClient<FavoriteToggleResponse>(
    `/api/v1/products/${productId}/favorite`,
    { method: 'POST' },
  );
}

export async function removeFavorite(
  productId: number,
): Promise<FavoriteToggleResponse> {
  return apiClient<FavoriteToggleResponse>(
    `/api/v1/products/${productId}/favorite`,
    { method: 'DELETE' },
  );
}

export async function syncFavorites(
  productIds: number[],
): Promise<FavoritesSyncResponse> {
  return apiClient<FavoritesSyncResponse>('/api/v1/favorites/sync', {
    method: 'POST',
    body: JSON.stringify({ product_ids: productIds }),
  });
}

export async function likeProduct(
  productId: number,
): Promise<ProductLikeResponse> {
  return apiClient<ProductLikeResponse>(
    `/api/v1/products/${productId}/like`,
    { method: 'POST' },
  );
}

export async function unlikeProduct(
  productId: number,
): Promise<ProductLikeResponse> {
  return apiClient<ProductLikeResponse>(
    `/api/v1/products/${productId}/like`,
    { method: 'DELETE' },
  );
}

export async function followStore(
  storeId: number,
): Promise<StoreFollowResponse> {
  return apiClient<StoreFollowResponse>(`/api/v1/stores/${storeId}/follow`, {
    method: 'POST',
  });
}

export async function unfollowStore(
  storeId: number,
): Promise<StoreFollowResponse> {
  return apiClient<StoreFollowResponse>(`/api/v1/stores/${storeId}/follow`, {
    method: 'DELETE',
  });
}

export async function listFollowingStores(): Promise<
  PaginatedResponse<StoreDetails>
> {
  const data = await apiClient<PaginatedResponse<StoreDetails> | StoreDetails[]>(
    '/api/v1/stores/following',
  );
  return normalizePaginated(data);
}

export async function listProductComments(
  productId: number,
  page?: number,
): Promise<PaginatedResponse<ProductComment>> {
  const path = page
    ? `/api/v1/products/${productId}/comments?page=${page}`
    : `/api/v1/products/${productId}/comments`;
  const data = await apiClient<PaginatedResponse<ProductComment> | ProductComment[]>(
    path,
  );
  return normalizePaginated(data);
}

export async function createProductComment(
  productId: number,
  comment: string,
): Promise<ProductComment> {
  return apiClient<ProductComment>(`/api/v1/products/${productId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ comment: comment.trim() }),
  });
}

export async function deleteProductComment(
  productId: number,
  commentId: number,
): Promise<void> {
  await apiClient<unknown>(
    `/api/v1/products/${productId}/comments/${commentId}`,
    { method: 'DELETE' },
  );
}

export async function createReport(payload: {
  product_id?: number | null;
  comment_id?: number | null;
  reason: ProductReportReason;
  description?: string;
}): Promise<ProductReport> {
  return apiClient<ProductReport>('/api/v1/reports', {
    method: 'POST',
    body: JSON.stringify({
      ...(payload.product_id ? { product_id: payload.product_id } : {}),
      ...(payload.comment_id ? { comment_id: payload.comment_id } : {}),
      reason: payload.reason,
      description: payload.description?.trim() ?? '',
    }),
  });
}

export async function listAdminReports(params: {
  status?: ProductReportStatus;
  reason?: ProductReportReason;
  target_type?: 'product' | 'comment';
  product_id?: number;
} = {}): Promise<PaginatedResponse<ProductReport>> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.reason) qs.set('reason', params.reason);
  if (params.target_type) qs.set('target_type', params.target_type);
  if (params.product_id) qs.set('product_id', String(params.product_id));
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const data = await apiClient<PaginatedResponse<ProductReport> | ProductReport[]>(
    `/api/v1/admin/reports${query}`,
  );
  return normalizePaginated(data);
}

export async function reviewAdminReport(
  reportId: number,
  payload: {
    status: 'under_review' | 'resolved' | 'rejected';
    review_note?: string;
  },
): Promise<ProductReport> {
  return apiClient<ProductReport>(`/api/v1/admin/reports/${reportId}/review`, {
    method: 'PATCH',
    body: JSON.stringify({
      status: payload.status,
      ...(payload.review_note?.trim()
        ? { review_note: payload.review_note.trim() }
        : {}),
    }),
  });
}
