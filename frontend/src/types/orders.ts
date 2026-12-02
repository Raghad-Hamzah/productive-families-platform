import type {
  Currency,
  DecimalString,
  ISODateTimeString,
  JsonValue,
} from './common';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export type DeliveryAddressSnapshot = {
  address_line: string;
  district_id: number;
  district_name: string;
  governorate_id: number;
  governorate_name: string;
  additional_details?: string;
  [key: string]: JsonValue | undefined;
};

export type Order = {
  id: number;
  order_number: string;
  customer_id: number;
  store_id: number;
  status: OrderStatus;
  total_amount: DecimalString;
  currency: Currency;
  delivery_address: DeliveryAddressSnapshot;
  customer_note: string | null;
  merchant_note: string | null;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type OrderItem = {
  id: number;
  order_id: number;
  product_id: number | null;
  offer_id: number | null;
  product_name_snapshot: string;
  unit_price: DecimalString;
  currency: Currency;
  quantity: number;
  subtotal: DecimalString;
  created_at: ISODateTimeString;
};