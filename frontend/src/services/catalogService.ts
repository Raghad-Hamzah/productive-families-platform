import { ApiClientError, apiClient } from '../api/apiClient';
import type {
  Category,
  ImageSearchResponse,
  Product,
  ProductAvailabilityStatus,
  ProductImage,
  ProductImageUploadResponse,
  ProductPaymentOptions,
} from '../types/catalog';
import type { Currency, PaginatedResponse } from '../types/common';

export type ListCategoriesParams = {
  search?: string;
  is_active?: boolean;
};

export type CategoryWritePayload = {
  name: string;
  description?: string;
  is_active?: boolean;
};

export type ListProductsParams = {
  page?: number;
  store_id?: number;
  category_id?: number;
  governorate_id?: number;
  district_id?: number;
  availability_status?: ProductAvailabilityStatus;
  currency?: Currency;
  search?: string;
};

export type SearchProductsParams = {
  q?: string;
  search?: string;
  category_id?: number;
  store_id?: number;
  governorate_id?: number;
  district_id?: number;
  currency?: Currency;
  min_price?: string;
  max_price?: string;
  page?: number;
};

export type CreateProductPayload = {
  store_id: number;
  category_id: number;
  name: string;
  description?: string;
  price: string;
  currency: Currency;
  quantity: number;
  availability_status?: ProductAvailabilityStatus;
  is_active?: boolean;
  payment_options?: ProductPaymentOptions;
};

export type UpdateProductPayload = {
  category_id?: number;
  name?: string;
  description?: string;
  price?: string;
  currency?: Currency;
  quantity?: number;
  availability_status?: ProductAvailabilityStatus;
  is_active?: boolean;
  payment_options?: ProductPaymentOptions;
};

export type UploadProductImagePayload = {
  image: File;
  is_primary?: boolean;
  alt_text?: string;
  display_order?: number;
};

export type UpdateProductImagePayload = {
  image?: File;
  is_primary?: boolean;
  alt_text?: string;
  display_order?: number;
};

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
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

export async function listCategories(
  params: ListCategoriesParams = {},
): Promise<PaginatedResponse<Category>> {
  const query = buildQuery({
    search: params.search?.trim() || undefined,
    is_active: params.is_active,
  });
  const data = await apiClient<PaginatedResponse<Category> | Category[]>(
    `/api/v1/categories${query}`,
  );
  return normalizePaginated(data);
}

export async function getCategory(categoryId: number): Promise<Category> {
  return apiClient<Category>(`/api/v1/categories/${categoryId}`);
}

export async function createCategory(
  payload: CategoryWritePayload,
): Promise<Category> {
  return apiClient<Category>('/api/v1/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCategory(
  categoryId: number,
  payload: Partial<CategoryWritePayload>,
): Promise<Category> {
  return apiClient<Category>(`/api/v1/categories/${categoryId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function listPublicProducts(
  params: ListProductsParams = {},
): Promise<PaginatedResponse<Product>> {
  const query = buildQuery({
    page: params.page,
    store_id: params.store_id,
    category_id: params.category_id,
    governorate_id: params.governorate_id,
    district_id: params.district_id,
    availability_status: params.availability_status,
    currency: params.currency,
    search: params.search?.trim() || undefined,
  });
  const data = await apiClient<PaginatedResponse<Product> | Product[]>(
    `/api/v1/products${query}`,
  );
  return normalizePaginated(data);
}

export async function listMyProducts(
  params: ListProductsParams = {},
): Promise<PaginatedResponse<Product>> {
  const query = buildQuery({
    page: params.page,
    store_id: params.store_id,
    category_id: params.category_id,
    availability_status: params.availability_status,
    currency: params.currency,
    search: params.search?.trim() || undefined,
  });
  const data = await apiClient<PaginatedResponse<Product> | Product[]>(
    `/api/v1/products/my${query}`,
  );
  return normalizePaginated(data);
}

export async function getProduct(productId: number): Promise<Product> {
  return apiClient<Product>(`/api/v1/products/${productId}`);
}

export async function createProduct(
  payload: CreateProductPayload,
): Promise<Product> {
  return apiClient<Product>('/api/v1/products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateProduct(
  productId: number,
  payload: UpdateProductPayload,
): Promise<Product> {
  return apiClient<Product>(`/api/v1/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function archiveProduct(productId: number): Promise<void> {
  await apiClient<unknown>(`/api/v1/products/${productId}`, {
    method: 'DELETE',
  });
}

export async function listProductImages(
  productId: number,
): Promise<ProductImage[]> {
  const data = await apiClient<PaginatedResponse<ProductImage> | ProductImage[]>(
    `/api/v1/products/${productId}/images`,
  );
  return Array.isArray(data) ? data : data.results;
}

export async function uploadProductImage(
  productId: number,
  payload: UploadProductImagePayload,
): Promise<ProductImageUploadResponse> {
  const formData = new FormData();
  formData.append('image', payload.image);
  if (payload.is_primary !== undefined) {
    formData.append('is_primary', String(payload.is_primary));
  }
  if (payload.alt_text !== undefined) {
    formData.append('alt_text', payload.alt_text);
  }
  if (payload.display_order !== undefined) {
    formData.append('display_order', String(payload.display_order));
  }

  return apiClient<ProductImageUploadResponse>(
    `/api/v1/products/${productId}/images`,
    {
      method: 'POST',
      body: formData,
    },
  );
}

export async function updateProductImage(
  productId: number,
  imageId: number,
  payload: UpdateProductImagePayload,
): Promise<ProductImageUploadResponse> {
  if (payload.image instanceof File) {
    const formData = new FormData();
    formData.append('image', payload.image);
    if (payload.is_primary !== undefined) {
      formData.append('is_primary', String(payload.is_primary));
    }
    if (payload.alt_text !== undefined) {
      formData.append('alt_text', payload.alt_text);
    }
    if (payload.display_order !== undefined) {
      formData.append('display_order', String(payload.display_order));
    }
    return apiClient<ProductImageUploadResponse>(
      `/api/v1/products/${productId}/images/${imageId}`,
      {
        method: 'PATCH',
        body: formData,
      },
    );
  }

  return apiClient<ProductImageUploadResponse>(
    `/api/v1/products/${productId}/images/${imageId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteProductImage(
  productId: number,
  imageId: number,
): Promise<void> {
  await apiClient<unknown>(
    `/api/v1/products/${productId}/images/${imageId}`,
    {
      method: 'DELETE',
    },
  );
}

export async function searchProducts(
  params: SearchProductsParams = {},
): Promise<PaginatedResponse<Product>> {
  const query = buildQuery({
    q: params.q?.trim() || undefined,
    search: params.search?.trim() || undefined,
    category_id: params.category_id,
    store_id: params.store_id,
    governorate_id: params.governorate_id,
    district_id: params.district_id,
    currency: params.currency,
    min_price: params.min_price?.trim() || undefined,
    max_price: params.max_price?.trim() || undefined,
    page: params.page,
  });
  const data = await apiClient<PaginatedResponse<Product> | Product[]>(
    `/api/v1/search${query}`,
  );
  return normalizePaginated(data);
}

export async function searchProductsByImage(payload: {
  image: File;
  score_threshold?: number | null;
}): Promise<ImageSearchResponse> {
  const formData = new FormData();
  formData.append('image', payload.image);
  if (
    payload.score_threshold !== undefined &&
    payload.score_threshold !== null
  ) {
    formData.append('score_threshold', String(payload.score_threshold));
  }

  try {
    return await apiClient<ImageSearchResponse>('/api/v1/image-search', {
      method: 'POST',
      body: formData,
    });
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 503 || error.status === 504)) {
      throw new ApiClientError(
        error.status,
        'خدمة البحث بالصورة غير متاحة مؤقتًا أو استغرق الطلب وقتًا أطول من المعتاد. يرجى المحاولة لاحقًا أو استخدام البحث النصي.',
        error.details,
        error.code,
        error.fieldErrors,
      );
    }
    throw error;
  }
}

export const PRODUCT_PAYMENT_LABELS: Record<ProductPaymentOptions, string> = {
  cash_on_delivery: 'عند الاستلام',
  bank_transfer: 'تحويل بنكي متاح',
  both: 'عند الاستلام • تحويل بنكي متاح',
};

export function formatCurrencyArabic(currency: Currency): string {
  return currency === 'SAR' ? 'ريال سعودي' : 'ريال يمني';
}
