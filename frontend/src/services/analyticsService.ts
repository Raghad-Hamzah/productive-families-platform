import { ApiClientError, apiClient } from '../api/apiClient';

export type AnalyticsRecommendation = {
  id?: string | number;
  title: string;
  description: string;
  reason?: string;
  priority: 'high' | 'medium' | 'low';
  category?: string;
};

export type AnalyticsBarDatum = {
  label: string;
  value: number;
  sublabel?: string;
};

export type StoreAnalyticsData = {
  store_id: number;
  active_products: number;
  followers_count: number;
  likes_count: number;
  active_offers: number;
  participating_campaigns: number;
  total_orders: number;
  completed_orders: number;
  rejected_orders: number;
  total_order_value_sar: string;
  total_order_value_yer: string;
  top_products: AnalyticsBarDatum[];
  top_liked_products: AnalyticsBarDatum[];
  category_distribution: AnalyticsBarDatum[];
  insights_summary?: string;
  recommendations: AnalyticsRecommendation[];
  generated_at?: string;
};

export type AdminAnalyticsData = {
  total_users: number;
  total_stores: number;
  approved_stores: number;
  pending_stores: number;
  rejected_stores: number;
  total_products: number;
  active_offers: number;
  active_campaigns: number;
  open_reports: number;
  total_likes: number;
  total_follows: number;
  total_orders: number;
  total_coordinator_sessions: number;
  stores_by_governorate: AnalyticsBarDatum[];
  products_by_category: AnalyticsBarDatum[];
  top_stores: AnalyticsBarDatum[];
  insights_summary?: string;
  recommendations: AnalyticsRecommendation[];
  generated_at?: string;
};

type AnyRecord = Record<string, unknown>;

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeRecommendations(raw: unknown): AnalyticsRecommendation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx): AnalyticsRecommendation | null => {
      if (typeof item === 'string' && item.trim()) {
        return {
          id: idx,
          title: 'توصية ذكية',
          description: item.trim(),
          priority: 'medium',
        };
      }
      if (typeof item !== 'object' || item === null) return null;
      const rec = item as AnyRecord;
      const priorityRaw = String(rec.priority ?? 'medium').toLowerCase();
      const priority: 'high' | 'medium' | 'low' =
        priorityRaw === 'high' || priorityRaw === 'low'
          ? priorityRaw
          : 'medium';
      const title = String(rec.title ?? rec.heading ?? 'توصية ذكية');
      const description = String(
        rec.description ??
          rec.recommendation ??
          rec.message ??
          rec.detail ??
          '',
      );
      const reason =
        typeof rec.reason === 'string' && rec.reason.trim()
          ? rec.reason.trim()
          : undefined;
      if (!title && !description) return null;
      return {
        id: (rec.id as string | number | undefined) ?? idx,
        title,
        description,
        reason,
        priority,
        category: typeof rec.category === 'string' ? rec.category : undefined,
      };
    })
    .filter((x): x is AnalyticsRecommendation => x !== null);
}

function normalizeBarList(
  raw: unknown,
  labelKeys: string[],
  valueKeys: string[],
): AnalyticsBarDatum[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): AnalyticsBarDatum | null => {
      if (typeof entry !== 'object' || entry === null) return null;
      const rec = entry as AnyRecord;
      let label = '';
      for (const k of labelKeys) {
        if (typeof rec[k] === 'string' && rec[k].trim()) {
          label = rec[k].trim();
          break;
        }
      }
      let value = 0;
      for (const k of valueKeys) {
        if (rec[k] !== undefined && rec[k] !== null) {
          value = toNumber(rec[k], 0);
          break;
        }
      }
      if (!label) return null;
      return { label, value };
    })
    .filter((x): x is AnalyticsBarDatum => x !== null);
}

function normalizeStoreAnalytics(
  storeId: number,
  rawInput: unknown,
): StoreAnalyticsData {
  const raw = (
    typeof rawInput === 'object' && rawInput !== null ? rawInput : {}
  ) as AnyRecord;
  const metrics = (
    typeof raw.metrics === 'object' && raw.metrics !== null ? raw.metrics : raw
  ) as AnyRecord;
  const insights = (
    typeof raw.insights === 'object' && raw.insights !== null
      ? raw.insights
      : null
  ) as AnyRecord | null;

  const topProductsRaw =
    raw.top_products ??
    metrics.top_products ??
    [];

  const topLikedRaw =
    raw.top_liked_products ??
    metrics.top_liked_products ??
    raw.most_liked_products ??
    metrics.most_liked_products ??
    [];

  const categoryRaw =
    raw.category_distribution ??
    metrics.category_distribution ??
    raw.products_by_category ??
    metrics.products_by_category ??
    [];

  return {
    store_id: toNumber(metrics.store_id ?? raw.store_id, storeId),
    active_products: toNumber(metrics.active_products, 0),
    followers_count: toNumber(
      metrics.followers_count ?? raw.followers_count,
      0,
    ),
    likes_count: toNumber(
      metrics.total_likes ??
        metrics.likes_count ??
        raw.total_likes ??
        raw.likes_count,
      0,
    ),
    active_offers: toNumber(metrics.active_offers, 0),
    participating_campaigns: toNumber(metrics.participating_campaigns, 0),
    total_orders: toNumber(metrics.total_orders, 0),
    completed_orders: toNumber(metrics.completed_orders, 0),
    rejected_orders: toNumber(metrics.rejected_orders, 0),
    total_order_value_sar: String(metrics.total_order_value_sar ?? '0.00'),
    total_order_value_yer: String(metrics.total_order_value_yer ?? '0.00'),
    top_products: normalizeBarList(
      topProductsRaw,
      ['product_name', 'name', 'label'],
      ['orders_count', 'total_quantity', 'interactions_count', 'likes_count', 'value', 'count'],
    ),
    top_liked_products: normalizeBarList(
      topLikedRaw,
      ['product_name', 'name', 'label'],
      ['likes_count', 'interactions_count', 'value', 'count'],
    ),
    category_distribution: normalizeBarList(
      categoryRaw,
      ['category_name', 'name', 'label'],
      ['products_count', 'count', 'value'],
    ),
    insights_summary:
      typeof insights?.summary === 'string' && insights.summary.trim()
        ? insights.summary.trim()
        : undefined,
    recommendations: normalizeRecommendations(
      insights?.recommendations ??
        raw.recommendations ??
        raw.ai_recommendations ??
        metrics.recommendations,
    ),
    generated_at:
      typeof raw.generated_at === 'string'
        ? raw.generated_at
        : typeof metrics.generated_at === 'string'
          ? metrics.generated_at
          : undefined,
  };
}

export async function getStoreAnalytics(
  storeId: number,
): Promise<StoreAnalyticsData> {
  try {
    const res = await apiClient<unknown>(`/api/v1/stores/${storeId}/analytics`);
    return normalizeStoreAnalytics(storeId, res);
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 404) {
      const fallback = await apiClient<unknown>(
        `/api/v1/stores/${storeId}/analytics/metrics`,
      );
      return normalizeStoreAnalytics(storeId, fallback);
    }
    throw err;
  }
}

export async function getAdminAnalytics(): Promise<AdminAnalyticsData> {
  const rawInput = await apiClient<unknown>('/api/v1/admin/analytics');
  const raw = (
    typeof rawInput === 'object' && rawInput !== null ? rawInput : {}
  ) as AnyRecord;
  const summary = (
    typeof raw.summary === 'object' && raw.summary !== null
      ? raw.summary
      : typeof raw.metrics === 'object' && raw.metrics !== null
        ? raw.metrics
        : raw
  ) as AnyRecord;
  const insights = (
    typeof raw.insights === 'object' && raw.insights !== null
      ? raw.insights
      : null
  ) as AnyRecord | null;

  const rawTopStores =
    raw.top_stores ??
    raw.most_interactive_stores ??
    summary.top_stores ??
    [];
  const topStoresNormalized: AnalyticsBarDatum[] = Array.isArray(rawTopStores)
    ? rawTopStores
        .map((entry): AnalyticsBarDatum | null => {
          if (typeof entry !== 'object' || entry === null) return null;
          const rec = entry as AnyRecord;
          const label = String(rec.store_name ?? rec.name ?? rec.label ?? '').trim();
          if (!label) return null;
          const explicit =
            rec.score ?? rec.interactions_count ?? rec.value ?? rec.count;
          const computed =
            explicit !== undefined && explicit !== null
              ? toNumber(explicit, 0)
              : toNumber(rec.followers_count, 0) + toNumber(rec.likes_count, 0);
          return { label, value: computed };
        })
        .filter((x): x is AnalyticsBarDatum => x !== null)
    : [];

  return {
    total_users: toNumber(summary.total_users ?? summary.users_count, 0),
    total_stores: toNumber(summary.total_stores ?? summary.stores_count, 0),
    approved_stores: toNumber(summary.approved_stores, 0),
    pending_stores: toNumber(summary.pending_stores, 0),
    rejected_stores: toNumber(summary.rejected_stores, 0),
    total_products: toNumber(
      summary.total_products ?? summary.active_products ?? summary.products_count,
      0,
    ),
    active_offers: toNumber(summary.active_offers ?? summary.offers_count, 0),
    active_campaigns: toNumber(
      summary.active_campaigns ?? summary.campaigns_count,
      0,
    ),
    open_reports: toNumber(
      summary.open_reports ?? summary.pending_reports ?? summary.reports_count,
      0,
    ),
    total_likes: toNumber(summary.total_likes ?? summary.likes_count, 0),
    total_follows: toNumber(summary.total_follows ?? summary.follows_count, 0),
    total_orders: toNumber(summary.total_orders ?? summary.orders_count, 0),
    total_coordinator_sessions: toNumber(
      summary.total_coordinator_sessions ?? summary.coordinator_sessions,
      0,
    ),
    stores_by_governorate: normalizeBarList(
      raw.stores_by_governorate ?? summary.stores_by_governorate,
      ['governorate_name', 'name', 'label'],
      ['stores_count', 'count', 'value'],
    ),
    products_by_category: normalizeBarList(
      raw.products_by_category ?? summary.products_by_category,
      ['category_name', 'name', 'label'],
      ['products_count', 'count', 'value'],
    ),
    top_stores: topStoresNormalized,
    insights_summary:
      typeof insights?.summary === 'string' && insights.summary.trim()
        ? insights.summary.trim()
        : undefined,
    recommendations: normalizeRecommendations(
      insights?.recommendations ??
        raw.recommendations ??
        raw.ai_recommendations ??
        summary.recommendations,
    ),
    generated_at:
      typeof raw.generated_at === 'string' ? raw.generated_at : undefined,
  };
}
