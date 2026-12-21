import type { Product } from './catalog';
import type {
  Currency,
  DecimalString,
  ISODateTimeString,
} from './common';

export type OfferStatus =
  | 'draft'
  | 'active'
  | 'expired'
  | 'cancelled';

export type Offer = {
  id: number;
  product_id: number;
  title: string;
  description: string | null;
  original_price: DecimalString;
  discount_price: DecimalString;
  currency: Currency;
  quantity_limit?: number | null;
  remaining_quantity?: number | null;
  starts_at: ISODateTimeString;
  ends_at: ISODateTimeString;
  status: OfferStatus;
  product_name?: string;
  product_image?: string | null;
  store_id?: number;
  store_name?: string;
  store_governorate_id?: number;
  store_governorate_name?: string;
  store_district_id?: number;
  store_district_name?: string;
  store_is_verified?: boolean;
  category_id?: number;
  category_name?: string;
  product?: Product;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type SeasonalCampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'active'
  | 'ended'
  | 'cancelled';

export type SeasonalCampaign = {
  id: number;
  name: string;
  home_banner_image: string | null;
  page_banner_image: string | null;
  description: string | null;
  primary_color: string;
  secondary_color: string;
  card_color: string;
  text_color: string;
  starts_at: ISODateTimeString;
  ends_at: ISODateTimeString;
  status: SeasonalCampaignStatus;
  created_by_id: number;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type CampaignProduct = {
  id: number;
  campaign_id: number;
  product_id: number;
  added_by_id: number;
  product?: Product;
  created_at: ISODateTimeString;
};
