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

export type CoordinatorChatHistoryItem = {
  role: 'user' | 'assistant';
  content: string;
};

export type CoordinatorCurrentPlanItem = {
  slot_key: string;
  slot_label: string;
  product_id: number;
  product_name?: string;
  store_id?: number;
  effective_price?: string;
};

export type CoordinatorPriceMode = 'balanced' | 'cheaper' | 'premium';

export type CoordinatorChatContext = {
  occasion?: string | null;
  budget?: string | null;
  currency?: Currency | null;
  preferences?: string[];
  governorate_id?: number | null;
  district_id?: number | null;
  governorate_name?: string | null;
  district_name?: string | null;
  clear_location?: boolean;
  wants_reset_occasion?: boolean;
  single_store_preferred?: boolean;
  price_mode?: CoordinatorPriceMode;
  locked_product_ids?: number[];
  excluded_product_ids?: number[];
  current_plan_items?: CoordinatorCurrentPlanItem[];
};

export type CoordinatorBudgetOption = {
  tier?: 'economic' | 'balanced' | 'complete';
  label: string;
  budget: string;
  currency?: Currency;
  description?: string;
  prompt?: string;
};

export type CoordinatorSimilarProduct = Product & {
  similarity_score?: number;
};

export type CoordinatorChatPayload = {
  session_id?: number | string | null;
  message: string;
  history?: CoordinatorChatHistoryItem[];
  context?: CoordinatorChatContext;
  currency?: Currency | null;
  governorate_id?: number;
  district_id?: number;
  clear_location?: boolean;
  locked_product_ids?: number[];
  excluded_product_ids?: number[];
  inspiration_image?: File | null;
  voice_mode?: boolean;
};

export type CoordinatorChatAction = 'chat' | 'plan';

export type CoordinatorChatResponse = {
  session_id?: number | string | null;
  action: CoordinatorChatAction;
  reply: string;
  extracted_context?: CoordinatorChatContext | null;
  plan: CoordinatorPlanResponse | null;
  similar_products?: CoordinatorSimilarProduct[];
  image_match_mode?: string;
  suggested_replies?: string[];
  budget_options?: CoordinatorBudgetOption[];
  source: string;
};

export type CoordinatorTranscribeResponse = {
  text: string;
  language?: string;
};

export type CoordinatorSessionMessage = {
  id?: number | string;
  role?: 'user' | 'assistant';
  sender_type?: 'user' | 'assistant';
  content?: string;
  message?: string;
  plan?: CoordinatorPlanResponse | null;
  similar_products?: CoordinatorSimilarProduct[];
  image_match_mode?: string;
  suggested_replies?: string[];
  metadata?: {
    suggested_replies?: string[];
    plan?: CoordinatorPlanResponse | null;
    similar_products?: CoordinatorSimilarProduct[];
    image_match_mode?: string;
    [key: string]: unknown;
  } | null;
  created_at?: string;
};

export type CoordinatorSessionSummary = {
  id: number;
  title?: string | null;
  occasion?: string | null;
  budget?: string | null;
  currency?: Currency | null;
  status?: string;
  messages_count?: number;
  items_count?: number;
  created_at: string;
  updated_at: string;
};

export type CoordinatorSessionDetail = CoordinatorSessionSummary & {
  context?: CoordinatorChatContext | null;
  messages?: CoordinatorSessionMessage[];
  history?: CoordinatorChatHistoryItem[];
  latest_plan?: CoordinatorPlanResponse | null;
  plan?: CoordinatorPlanResponse | null;
  suggested_replies?: string[];
  locked_product_ids?: number[];
  excluded_product_ids?: number[];
};
