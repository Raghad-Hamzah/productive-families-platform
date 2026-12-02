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

export type Product = {
  id: number;
  store_id: number;
  category_id: number;
  name: string;
  description: string | null;
  price: DecimalString;
  currency: Currency;
  quantity: number;
  availability_status: ProductAvailabilityStatus;
  is_active: boolean;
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