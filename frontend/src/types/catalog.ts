import type {
  Currency,
  DecimalString,
  ISODateTimeString,
} from './common';

export type Category = {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type ProductAvailabilityStatus =
  | 'draft'
  | 'active'
  | 'out_of_stock'
  | 'archived';

export type ProductPaymentOptions =
  | 'cash_on_delivery'
  | 'bank_transfer'
  | 'both';

export type Product = {
  id: number;
  store_id: number;
  store_name: string;
  store_username?: string | null;
  store_is_verified?: boolean;
  store_district_id: number;
  store_district_name: string;
  store_governorate_id: number;
  store_governorate_name: string;
  store_latitude?: string | number | null;
  store_longitude?: string | number | null;
  can_comment?: boolean;
  has_purchased?: boolean;
  category_id: number;
  category_name: string;
  name: string;
  description: string | null;
  price: DecimalString;
  currency: Currency;
  quantity: number;
  availability_status: ProductAvailabilityStatus;
  is_active: boolean;
  primary_image: string | null;
  primary_thumbnail: string | null;
  payment_options?: ProductPaymentOptions;
  likes_count?: number;
  is_liked?: boolean;
  is_favorited?: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type ProductImage = {
  id: number;
  product_id: number;
  image: string;
  thumbnail: string | null;
  is_primary: boolean;
  alt_text: string | null;
  display_order: number;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type ProductImageUploadResponse = ProductImage & {
  ai_indexed?: boolean;
  ai_index_warning?: string | null;
};

export type ImageSearchResultItem = Product & {
  similarity_score: number;
  matched_image_id: number | null;
};

export type ImageSearchResponse = {
  count: number;
  results: ImageSearchResultItem[];
};
