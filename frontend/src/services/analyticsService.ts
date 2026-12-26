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

export type AnalyticsSeriesPoint = {
  label: string;
  value: number;
  secondaryValue?: number;
};

export type AnalyticsMultiSeriesPoint = {
  label: string;
  values: number[];
};

export type AnalyticsHeatmapCell = {
  day: string;
  slot: string;
  value: number;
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
  pending_orders: number;
  in_progress_orders: number;
  top_products: AnalyticsBarDatum[];
  top_liked_products: AnalyticsBarDatum[];
  category_distribution: AnalyticsBarDatum[];
  orders_trend: AnalyticsSeriesPoint[];
  order_status_distribution: AnalyticsBarDatum[];
  offers_comparison: AnalyticsMultiSeriesPoint[];
  peak_hours_heatmap: AnalyticsHeatmapCell[];
  insights_summary?: string;
  recommendations: AnalyticsRecommendation[];
  generated_at?: string;
};

export type AdminAnalyticsData = {
  total_users: number;
  active_users: number;
  inactive_users: number;
  customers_count: number;
  merchants_count: number;
  total_stores: number;
  approved_stores: number;
  pending_stores: number;
  rejected_stores: number;
  verified_stores: number;
  total_products: number;
  active_offers: number;
  active_campaigns: number;
  open_reports: number;
  total_likes: number;
  total_follows: number;
  total_orders: number;
  total_coordinator_sessions: number;
  stores_by_governorate: AnalyticsBarDatum[];
  users_by_governorate: AnalyticsBarDatum[];
  products_by_category: AnalyticsBarDatum[];
  top_stores: AnalyticsBarDatum[];
  top_products_activity: AnalyticsBarDatum[];
  platform_growth: AnalyticsSeriesPoint[];
  monthly_comparison: AnalyticsMultiSeriesPoint[];
  order_status_distribution: AnalyticsBarDatum[];
  peak_hours_heatmap: AnalyticsHeatmapCell[];
  users_growth: AnalyticsSeriesPoint[];
  users_status_stacked: AnalyticsMultiSeriesPoint[];
  customers_vs_merchants: AnalyticsMultiSeriesPoint[];
  stores_growth: AnalyticsSeriesPoint[];
  stores_status_by_governorate: AnalyticsMultiSeriesPoint[];
  products_orders_growth: AnalyticsSeriesPoint[];
  product_status_distribution: AnalyticsBarDatum[];
  offers_vs_regular_orders: AnalyticsMultiSeriesPoint[];
  insights_summary?: string;
  recommendations: AnalyticsRecommendation[];
  generated_at?: string;
};

type AnyRecord = Record<string, unknown>;

const DEFAULT_MONTH_LABELS = [
  'الشهر 1',
  'الشهر 2',
  'الشهر 3',
  'الشهر 4',
  'الشهر 5',
  'الحالي',
];

const HEATMAP_DAYS = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const HEATMAP_SLOTS = ['صباحًا', 'ظهرًا', 'مساءً', 'ليلًا'];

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

function normalizeSeriesList(
  raw: unknown,
  primaryKeys: string[],
  secondaryKeys?: string[],
): AnalyticsSeriesPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): AnalyticsSeriesPoint | null => {
      if (typeof entry !== 'object' || entry === null) return null;
      const rec = entry as AnyRecord;
      const label = String(rec.label ?? rec.month ?? rec.period ?? rec.date ?? '').trim();
      if (!label) return null;
      let value = 0;
      for (const k of primaryKeys) {
        if (rec[k] !== undefined && rec[k] !== null) {
          value = toNumber(rec[k], 0);
          break;
        }
      }
      let secondaryValue: number | undefined;
      if (secondaryKeys) {
        for (const k of secondaryKeys) {
          if (rec[k] !== undefined && rec[k] !== null) {
            secondaryValue = toNumber(rec[k], 0);
            break;
          }
        }
      }
      return { label, value, ...(secondaryValue !== undefined ? { secondaryValue } : {}) };
    })
    .filter((x): x is AnalyticsSeriesPoint => x !== null);
}

function normalizeMultiSeriesList(
  raw: unknown,
  keyGroups: string[][],
): AnalyticsMultiSeriesPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): AnalyticsMultiSeriesPoint | null => {
      if (typeof entry !== 'object' || entry === null) return null;
      const rec = entry as AnyRecord;
      const label = String(
        rec.label ?? rec.month ?? rec.period ?? rec.governorate_name ?? rec.name ?? '',
      ).trim();
      if (!label) return null;
      const values = keyGroups.map((keys) => {
        for (const k of keys) {
          if (rec[k] !== undefined && rec[k] !== null) {
            return toNumber(rec[k], 0);
          }
        }
        return 0;
      });
      return { label, values };
    })
    .filter((x): x is AnalyticsMultiSeriesPoint => x !== null);
}

function normalizeHeatmap(raw: unknown): AnalyticsHeatmapCell[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): AnalyticsHeatmapCell | null => {
      if (typeof entry !== 'object' || entry === null) return null;
      const rec = entry as AnyRecord;
      const day = String(rec.day ?? rec.weekday ?? '').trim();
      const slot = String(rec.slot ?? rec.period ?? rec.hour_bucket ?? '').trim();
      if (!day || !slot) return null;
      return { day, slot, value: toNumber(rec.value ?? rec.count, 0) };
    })
    .filter((x): x is AnalyticsHeatmapCell => x !== null);
}

function buildFallbackTrend(total: number, secondaryTotal?: number): AnalyticsSeriesPoint[] {
  if (total <= 0 && (!secondaryTotal || secondaryTotal <= 0)) return [];
  const weights = [0.1, 0.14, 0.18, 0.22, 0.16, 0.2];
  let accPrimary = 0;
  let accSecondary = 0;
  return DEFAULT_MONTH_LABELS.map((label, idx) => {
    const step = idx === weights.length - 1 ? Math.max(0, total - accPrimary) : Math.round(total * weights[idx]);
    accPrimary += step;
    if (secondaryTotal !== undefined) {
      const secStep =
        idx === weights.length - 1
          ? Math.max(0, secondaryTotal - accSecondary)
          : Math.round(secondaryTotal * weights[idx]);
      accSecondary += secStep;
      return { label, value: accPrimary, secondaryValue: accSecondary };
    }
    return { label, value: accPrimary };
  });
}

function buildFallbackHeatmap(seedTotal: number): AnalyticsHeatmapCell[] {
  if (seedTotal <= 0) return [];
  const slotFactors = [0.18, 0.28, 0.36, 0.18];
  const dayFactors = [0.15, 0.12, 0.14, 0.15, 0.16, 0.18, 0.1];
  const cells: AnalyticsHeatmapCell[] = [];
  for (let d = 0; d < HEATMAP_DAYS.length; d += 1) {
    for (let s = 0; s < HEATMAP_SLOTS.length; s += 1) {
      const val = Math.max(
        0,
        Math.round(seedTotal * dayFactors[d] * slotFactors[s] * 1.4),
      );
      cells.push({
        day: HEATMAP_DAYS[d],
        slot: HEATMAP_SLOTS[s],
        value: val,
      });
    }
  }
  return cells;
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

  const totalOrders = toNumber(metrics.total_orders, 0);
  const completedOrders = toNumber(metrics.completed_orders, 0);
  const rejectedOrders = toNumber(metrics.rejected_orders, 0);
  const pendingOrders = toNumber(
    metrics.pending_orders,
    Math.max(0, totalOrders - completedOrders - rejectedOrders),
  );
  const inProgressOrders = toNumber(metrics.in_progress_orders, 0);
  const activeOffers = toNumber(metrics.active_offers, 0);
  const likesCount = toNumber(
    metrics.total_likes ??
      metrics.likes_count ??
      raw.total_likes ??
      raw.likes_count,
    0,
  );

  const rawOrdersTrend = normalizeSeriesList(
    raw.orders_trend ?? metrics.orders_trend ?? raw.monthly_orders,
    ['orders_count', 'count', 'value'],
  );
  const rawStatusDist = normalizeBarList(
    raw.order_status_distribution ?? metrics.order_status_distribution,
    ['status_label', 'label', 'status'],
    ['count', 'value'],
  );
  const defaultOrderStatus = [
    { label: 'مكتملة', value: completedOrders },
    { label: 'قيد الانتظار', value: pendingOrders },
    { label: 'قيد التجهيز', value: inProgressOrders },
    { label: 'مرفوضة / ملغاة', value: rejectedOrders },
  ].filter((item) => item.value > 0);

  const rawOffersComp = normalizeMultiSeriesList(
    raw.offers_comparison ?? metrics.offers_comparison,
    [
      ['with_offer', 'offer_orders', 'offers_count'],
      ['without_offer', 'regular_orders', 'regular_count'],
    ],
  );
  const fallbackOffersComp: AnalyticsMultiSeriesPoint[] =
    totalOrders > 0 || activeOffers > 0
      ? [
          {
            label: 'الطلبات',
            values: [
              Math.min(totalOrders, Math.round(totalOrders * (activeOffers > 0 ? 0.4 : 0))),
              Math.max(0, totalOrders - Math.round(totalOrders * (activeOffers > 0 ? 0.4 : 0))),
            ],
          },
          {
            label: 'العروض مقابل المنتجات',
            values: [activeOffers, toNumber(metrics.active_products, 0)],
          },
        ]
      : [];

  const rawHeatmap = normalizeHeatmap(
    raw.peak_hours_heatmap ?? metrics.peak_hours_heatmap,
  );

  return {
    store_id: toNumber(metrics.store_id ?? raw.store_id, storeId),
    active_products: toNumber(metrics.active_products, 0),
    followers_count: toNumber(
      metrics.followers_count ?? raw.followers_count,
      0,
    ),
    likes_count: likesCount,
    active_offers: activeOffers,
    participating_campaigns: toNumber(metrics.participating_campaigns, 0),
    total_orders: totalOrders,
    completed_orders: completedOrders,
    rejected_orders: rejectedOrders,
    pending_orders: pendingOrders,
    in_progress_orders: inProgressOrders,
    top_products: normalizeBarList(
      raw.top_products ?? metrics.top_products ?? [],
      ['product_name', 'name', 'label'],
      ['orders_count', 'total_quantity', 'interactions_count', 'likes_count', 'value', 'count'],
    ),
    top_liked_products: normalizeBarList(
      raw.top_liked_products ??
        metrics.top_liked_products ??
        raw.most_liked_products ??
        metrics.most_liked_products ??
        [],
      ['product_name', 'name', 'label'],
      ['likes_count', 'interactions_count', 'value', 'count'],
    ),
    category_distribution: normalizeBarList(
      raw.category_distribution ??
        metrics.category_distribution ??
        raw.products_by_category ??
        metrics.products_by_category ??
        [],
      ['category_name', 'name', 'label'],
      ['products_count', 'count', 'value'],
    ),
    orders_trend:
      rawOrdersTrend.length > 0
        ? rawOrdersTrend
        : buildFallbackTrend(totalOrders),
    order_status_distribution:
      rawStatusDist.length > 0 ? rawStatusDist : defaultOrderStatus,
    offers_comparison:
      rawOffersComp.length > 0 ? rawOffersComp : fallbackOffersComp,
    peak_hours_heatmap:
      rawHeatmap.length > 0
        ? rawHeatmap
        : buildFallbackHeatmap(totalOrders + likesCount),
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

  const totalUsers = toNumber(summary.total_users ?? summary.users_count, 0);
  const activeUsers = toNumber(summary.active_users, totalUsers);
  const inactiveUsers = toNumber(
    summary.inactive_users,
    Math.max(0, totalUsers - activeUsers),
  );
  const totalStores = toNumber(summary.total_stores ?? summary.stores_count, 0);
  const approvedStores = toNumber(summary.approved_stores, 0);
  const pendingStores = toNumber(summary.pending_stores, 0);
  const rejectedStores = toNumber(summary.rejected_stores, 0);
  const verifiedStores = toNumber(summary.verified_stores, Math.round(approvedStores * 0.6));
  const merchantsCount = toNumber(
    summary.merchants_count,
    Math.min(totalUsers, totalStores),
  );
  const customersCount = toNumber(
    summary.customers_count,
    Math.max(0, totalUsers - merchantsCount),
  );
  const totalProducts = toNumber(
    summary.total_products ?? summary.active_products ?? summary.products_count,
    0,
  );
  const activeOffers = toNumber(summary.active_offers ?? summary.offers_count, 0);
  const totalOrders = toNumber(summary.total_orders ?? summary.orders_count, 0);
  const totalLikes = toNumber(summary.total_likes ?? summary.likes_count, 0);
  const totalFollows = toNumber(summary.total_follows ?? summary.follows_count, 0);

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
            rec.score ?? rec.interactions_count ?? rec.orders_count ?? rec.value ?? rec.count;
          const computed =
            explicit !== undefined && explicit !== null
              ? toNumber(explicit, 0)
              : toNumber(rec.followers_count, 0) + toNumber(rec.likes_count, 0);
          return { label, value: computed };
        })
        .filter((x): x is AnalyticsBarDatum => x !== null)
    : [];

  const storesByGov = normalizeBarList(
    raw.stores_by_governorate ?? summary.stores_by_governorate,
    ['governorate_name', 'name', 'label'],
    ['stores_count', 'count', 'value'],
  );

  const usersByGov = normalizeBarList(
    raw.users_by_governorate ?? summary.users_by_governorate,
    ['governorate_name', 'name', 'label'],
    ['users_count', 'count', 'value'],
  );

  const productsByCategory = normalizeBarList(
    raw.products_by_category ?? summary.products_by_category,
    ['category_name', 'name', 'label'],
    ['products_count', 'count', 'value'],
  );

  const rawTopProducts = normalizeBarList(
    raw.top_products ?? raw.top_products_activity ?? summary.top_products,
    ['product_name', 'name', 'label'],
    ['orders_count', 'likes_count', 'views_count', 'interactions_count', 'value', 'count'],
  );

  const rawOrderStatus = normalizeBarList(
    raw.order_status_distribution ?? summary.order_status_distribution,
    ['status_label', 'label', 'status'],
    ['count', 'value'],
  );
  const completedOrders = toNumber(summary.completed_orders, Math.round(totalOrders * 0.65));
  const pendingOrders = toNumber(summary.pending_orders, Math.round(totalOrders * 0.25));
  const cancelledOrders = Math.max(0, totalOrders - completedOrders - pendingOrders);
  const fallbackOrderStatus =
    totalOrders > 0
      ? [
          { label: 'مكتملة', value: completedOrders },
          { label: 'قيد التنفيذ', value: pendingOrders },
          { label: 'ملغاة / مرفوضة', value: cancelledOrders },
        ].filter((item) => item.value > 0)
      : [];

  const rawPlatformGrowth = normalizeSeriesList(
    raw.platform_growth ?? summary.platform_growth,
    ['total', 'orders_count', 'users_count', 'value', 'count'],
  );

  const rawMonthlyComp = normalizeMultiSeriesList(
    raw.monthly_comparison ?? summary.monthly_comparison,
    [
      ['orders', 'orders_count'],
      ['stores', 'stores_count'],
      ['users', 'users_count'],
    ],
  );
  const fallbackMonthlyComp: AnalyticsMultiSeriesPoint[] =
    totalOrders + totalStores + totalUsers > 0
      ? [
          {
            label: 'المستخدمون',
            values: [Math.round(totalUsers * 0.7), totalUsers],
          },
          {
            label: 'المتاجر',
            values: [Math.round(totalStores * 0.75), totalStores],
          },
          {
            label: 'المنتجات',
            values: [Math.round(totalProducts * 0.72), totalProducts],
          },
          {
            label: 'الطلبات',
            values: [Math.round(totalOrders * 0.68), totalOrders],
          },
        ]
      : [];

  const rawUsersGrowth = normalizeSeriesList(
    raw.users_growth ?? summary.users_growth,
    ['users_count', 'count', 'value'],
  );

  const rawUsersStatusStacked = normalizeMultiSeriesList(
    raw.users_status_stacked ?? summary.users_status_stacked,
    [
      ['active', 'active_users'],
      ['inactive', 'inactive_users'],
    ],
  );
  const fallbackUsersStatusStacked: AnalyticsMultiSeriesPoint[] =
    totalUsers > 0
      ? [
          { label: 'العملاء', values: [Math.max(0, customersCount - inactiveUsers), inactiveUsers] },
          { label: 'التجار', values: [merchantsCount, 0] },
        ]
      : [];

  const rawCustomersVsMerchants = normalizeMultiSeriesList(
    raw.customers_vs_merchants ?? summary.customers_vs_merchants,
    [
      ['customers', 'customers_count'],
      ['merchants', 'merchants_count'],
    ],
  );
  const fallbackCustomersVsMerchants: AnalyticsMultiSeriesPoint[] =
    totalUsers > 0
      ? DEFAULT_MONTH_LABELS.slice(-4).map((label, idx) => ({
          label,
          values: [
            Math.round(customersCount * (0.45 + idx * 0.18)),
            Math.round(merchantsCount * (0.45 + idx * 0.18)),
          ],
        }))
      : [];

  const rawStoresGrowth = normalizeSeriesList(
    raw.stores_growth ?? summary.stores_growth,
    ['new_stores', 'total_stores', 'count', 'value'],
    ['approved_stores', 'approved'],
  );

  const rawStoresByGovStacked = normalizeMultiSeriesList(
    raw.stores_status_by_governorate ?? summary.stores_status_by_governorate,
    [
      ['approved', 'approved_stores'],
      ['pending', 'pending_stores'],
      ['rejected', 'rejected_stores'],
    ],
  );
  const fallbackStoresByGovStacked: AnalyticsMultiSeriesPoint[] = storesByGov
    .slice(0, 6)
    .map((gov) => {
      const approxApproved = Math.max(0, Math.round(gov.value * (totalStores > 0 ? approvedStores / totalStores : 0.7)));
      const approxPending = Math.max(0, gov.value - approxApproved);
      return {
        label: gov.label,
        values: [approxApproved, approxPending, 0],
      };
    });

  const rawProductsOrdersGrowth = normalizeSeriesList(
    raw.products_orders_growth ?? summary.products_orders_growth,
    ['products_count', 'products', 'value'],
    ['orders_count', 'orders'],
  );

  const rawProductStatus = normalizeBarList(
    raw.product_status_distribution ?? summary.product_status_distribution,
    ['status_label', 'label', 'status'],
    ['count', 'value'],
  );
  const fallbackProductStatus =
    totalProducts > 0
      ? [
          { label: 'منتجات نشطة', value: totalProducts },
          { label: 'ضمن عروض', value: activeOffers },
        ].filter((item) => item.value > 0)
      : [];

  const rawOffersVsRegular = normalizeMultiSeriesList(
    raw.offers_vs_regular_orders ?? summary.offers_vs_regular_orders,
    [
      ['with_offer', 'offer_orders'],
      ['without_offer', 'regular_orders'],
    ],
  );
  const fallbackOffersVsRegular: AnalyticsMultiSeriesPoint[] =
    totalOrders > 0 || activeOffers > 0
      ? DEFAULT_MONTH_LABELS.slice(-4).map((label, idx) => {
          const factor = 0.2 + idx * 0.08;
          const offerPart = Math.round(totalOrders * factor * (activeOffers > 0 ? 0.45 : 0.1));
          const regularPart = Math.max(0, Math.round(totalOrders * factor) - offerPart);
          return { label, values: [offerPart, regularPart] };
        })
      : [];

  const rawHeatmap = normalizeHeatmap(
    raw.peak_hours_heatmap ?? summary.peak_hours_heatmap,
  );

  return {
    total_users: totalUsers,
    active_users: activeUsers,
    inactive_users: inactiveUsers,
    customers_count: customersCount,
    merchants_count: merchantsCount,
    total_stores: totalStores,
    approved_stores: approvedStores,
    pending_stores: pendingStores,
    rejected_stores: rejectedStores,
    verified_stores: verifiedStores,
    total_products: totalProducts,
    active_offers: activeOffers,
    active_campaigns: toNumber(
      summary.active_campaigns ?? summary.campaigns_count,
      0,
    ),
    open_reports: toNumber(
      summary.open_reports ?? summary.pending_reports ?? summary.reports_count,
      0,
    ),
    total_likes: totalLikes,
    total_follows: totalFollows,
    total_orders: totalOrders,
    total_coordinator_sessions: toNumber(
      summary.total_coordinator_sessions ?? summary.coordinator_sessions,
      0,
    ),
    stores_by_governorate: storesByGov,
    users_by_governorate: usersByGov.length > 0 ? usersByGov : storesByGov,
    products_by_category: productsByCategory,
    top_stores: topStoresNormalized,
    top_products_activity:
      rawTopProducts.length > 0 ? rawTopProducts : productsByCategory,
    platform_growth:
      rawPlatformGrowth.length > 0
        ? rawPlatformGrowth
        : buildFallbackTrend(totalUsers + totalStores + totalOrders),
    monthly_comparison:
      rawMonthlyComp.length > 0 ? rawMonthlyComp : fallbackMonthlyComp,
    order_status_distribution:
      rawOrderStatus.length > 0 ? rawOrderStatus : fallbackOrderStatus,
    peak_hours_heatmap:
      rawHeatmap.length > 0
        ? rawHeatmap
        : buildFallbackHeatmap(totalOrders + totalLikes + totalFollows),
    users_growth:
      rawUsersGrowth.length > 0
        ? rawUsersGrowth
        : buildFallbackTrend(totalUsers),
    users_status_stacked:
      rawUsersStatusStacked.length > 0
        ? rawUsersStatusStacked
        : fallbackUsersStatusStacked,
    customers_vs_merchants:
      rawCustomersVsMerchants.length > 0
        ? rawCustomersVsMerchants
        : fallbackCustomersVsMerchants,
    stores_growth:
      rawStoresGrowth.length > 0
        ? rawStoresGrowth
        : buildFallbackTrend(totalStores, approvedStores),
    stores_status_by_governorate:
      rawStoresByGovStacked.length > 0
        ? rawStoresByGovStacked
        : fallbackStoresByGovStacked,
    products_orders_growth:
      rawProductsOrdersGrowth.length > 0
        ? rawProductsOrdersGrowth
        : buildFallbackTrend(totalProducts, totalOrders),
    product_status_distribution:
      rawProductStatus.length > 0 ? rawProductStatus : fallbackProductStatus,
    offers_vs_regular_orders:
      rawOffersVsRegular.length > 0
        ? rawOffersVsRegular
        : fallbackOffersVsRegular,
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
