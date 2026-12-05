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
  starts_at: ISODateTimeString;
  ends_at: ISODateTimeString;
  status: OfferStatus;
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
  home_banner_image: string;
  page_banner_image: string;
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
  created_at: ISODateTimeString;
};