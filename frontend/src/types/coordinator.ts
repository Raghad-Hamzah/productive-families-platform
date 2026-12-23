import type { Product } from './catalog';
import type { Currency } from './common';

export type GeoPriority = 'same_district' | 'same_governorate' | 'other';

export type CoordinatorPlanPayload = {
  occasion?: string;
  message?: string;
  budget: string;
  currency: Currency;
  governorate_id?: number;
  district_id?: number;
  preferences?: string[];
  excluded_product_ids?: number[];
};

export type CoordinatorPlanItem = {
  slot_key: string;
  slot_label: string;
  product: Product;
  effective_price: string;
  original_price: string;
  has_active_offer: boolean;
  savings: string;
  match_reason: string;
  geo_priority: GeoPriority;
};

export type CoordinatorUnfilledSlot = {
  slot_key: string;
  slot_label: string;
  reason: string;
};

export type CoordinatorPlanResponse = {
  occasion: string;
  summary: string;
  budget: string;
  currency: Currency;
  total_price: string;
  total_original_price: string;
  total_savings: string;
  remaining_budget: string;
  within_budget: boolean;
  stores_count: number;
  same_district_count: number;
  items: CoordinatorPlanItem[];
  unfilled_slots: CoordinatorUnfilledSlot[];
  source: string;
};

export type CoordinatorSwapPayload = {
  slot_key?: string;
  target_product_id: number;
  category_id?: number;
  remaining_budget: string;
  currency: Currency;
  governorate_id?: number;
  district_id?: number;
  excluded_product_ids: number[];
};

export type CoordinatorSwapAlternative = {
  product: Product;
  effective_price: string;
  original_price: string;
  has_active_offer: boolean;
  savings: string;
  match_reason: string;
  geo_priority: GeoPriority;
};

export type CoordinatorSwapResponse = {
  slot_key: string | null;
  alternatives: CoordinatorSwapAlternative[];
  source: string;
};
