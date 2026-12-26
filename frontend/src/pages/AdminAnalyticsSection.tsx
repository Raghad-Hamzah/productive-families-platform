import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityHeatmapChart,
  AiRecommendationsList,
  DonutDistributionChart,
  GovernorateGeoMapChart,
  GroupedBarChart,
  HorizontalBarChart,
  LineAreaChart,
  RankedBarChart,
  StackedBarChart,
} from '../components/AnalyticsCharts';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getAdminAnalytics } from '../services/analyticsService';
import './analyticsPages.css';

type AdminAnalyticsSubTab = 'platform' | 'users' | 'stores' | 'products';

const ANALYTICS_SUB_TABS: Array<{ id: AdminAnalyticsSubTab; label: string }> = [
  { id: 'platform', label: 'إحصائيات المنصة' },
  { id: 'users', label: 'إحصائيات المستخدمين' },
  { id: 'stores', label: 'إحصائيات المتاجر' },
  { id: 'products', label: 'المنتجات والعروض' },
];

export function AdminAnalyticsSection() {
  const [subTab, setSubTab] = useState<AdminAnalyticsSubTab>('platform');

  const analyticsQuery = useQuery({
    queryKey: ['admin', 'analytics'],
    queryFn: getAdminAnalytics,
    retry: false,
  });

  if (analyticsQuery.isPending) {
    return <LoadingState label="جارٍ تحميل التقارير وإحصائيات المنصة..." />;
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <ErrorState
        message="تعذر تحميل تقارير وإحصائيات المنصة حاليًا."
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  const data = analyticsQuery.data;

  const storeStatusChart = [
    { label: 'متاجر معتمدة', value: data.approved_stores },
    { label: 'قيد المراجعة', value: data.pending_stores },
    { label: 'مرفوضة', value: data.rejected_stores },
  ].filter((item) => item.value > 0);

  const verifiedStoresChart = [
    { label: 'متاجر موثّقة', value: data.verified_stores },
    {
      label: 'غير موثّقة بعد',
      value: Math.max(0, data.total_stores - data.verified_stores),
    },
  ].filter((item) => item.value > 0);

  const accountTypesChart = [
    { label: 'عملاء', value: data.customers_count },
    { label: 'تجار', value: data.merchants_count },
  ].filter((item) => item.value > 0);

  return (
    <div className="nataj-analytics-container">
      <nav
        className="nataj-analytics-subtabs"
        role="tablist"
        aria-label="أقسام إحصائيات المنصة"
      >
        {ANALYTICS_SUB_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            className={`nataj-analytics-subtab-btn${subTab === tab.id ? ' is-active' : ''}`}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {subTab === 'platform' ? (
        <>
          <section
            className="nataj-analytics-kpi-grid"
            aria-label="ملخص إحصائيات المنصة"
          >
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي المستخدمين</span>
              <strong>{data.total_users}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي المتاجر</span>
              <strong>{data.total_stores}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>المنتجات النشطة</span>
              <strong>{data.total_products}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي الطلبات</span>
              <strong>{data.total_orders}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>جلسات المنسّق الذكي</span>
              <strong>{data.total_coordinator_sessions}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>البلاغات المفتوحة</span>
              <strong>{data.open_reports}</strong>
            </article>
          </section>

          <AiRecommendationsList
            title="توصيات المنصة الذكية للإدارة"
            summary={data.insights_summary}
            recommendations={data.recommendations}
          />

          <section className="nataj-analytics-charts-grid">
            <LineAreaChart
              title="نمو المنصة الإجمالي"
              data={data.platform_growth}
              primaryLabel="النمو التراكمي"
            />
            <GroupedBarChart
              title="مقارنة شهرية لأداء المنصة"
              data={data.monthly_comparison}
              seriesLabels={['الفترة السابقة', 'الفترة الحالية']}
            />
          </section>

          <section className="nataj-analytics-charts-grid">
            <DonutDistributionChart
              title="توزيع حالات الطلبات"
              data={data.order_status_distribution}
            />
            <HorizontalBarChart
              title="أكثر التصنيفات نشاطًا"
              data={data.products_by_category}
              unitLabel="منتج"
            />
          </section>

          <ActivityHeatmapChart
            title="أوقات الذروة والنشاط على المنصة"
            cells={data.peak_hours_heatmap}
          />
        </>
      ) : null}

      {subTab === 'users' ? (
        <>
          <section className="nataj-analytics-charts-grid">
            <LineAreaChart
              title="نمو المستخدمين الجدد"
              data={data.users_growth}
              primaryLabel="مستخدمون جدد"
            />
            <DonutDistributionChart
              title="توزيع المستخدمين حسب نوع الحساب"
              data={accountTypesChart}
            />
          </section>

          <section className="nataj-analytics-charts-grid">
            <HorizontalBarChart
              title="توزيع المستخدمين حسب المحافظات"
              data={data.users_by_governorate}
              unitLabel="مستخدم"
            />
            <StackedBarChart
              title="المستخدمون النشطون مقابل المعطّلين"
              data={data.users_status_stacked}
              seriesLabels={['نشطون', 'معطّلون']}
            />
          </section>

          <GroupedBarChart
            title="العملاء مقابل التجار شهريًا"
            data={data.customers_vs_merchants}
            seriesLabels={['عملاء', 'تجار']}
          />
        </>
      ) : null}

      {subTab === 'stores' ? (
        <>
          <section className="nataj-analytics-charts-grid">
            <DonutDistributionChart
              title="توزيع المتاجر حسب الحالة"
              data={storeStatusChart}
            />
            <DonutDistributionChart
              title="نسبة المتاجر الموثّقة"
              data={verifiedStoresChart}
            />
          </section>

          <section className="nataj-analytics-charts-grid">
            <LineAreaChart
              title="المتاجر الجديدة مقابل المعتمدة"
              data={data.stores_growth}
              primaryLabel="المتاجر الجديدة"
              secondaryLabel="المتاجر المعتمدة"
            />
            <RankedBarChart
              title="المتاجر الأكثر تفاعلًا وطلبًا"
              data={data.top_stores}
              unitLabel="نقطة"
            />
          </section>

          <section className="nataj-analytics-charts-grid">
            <GovernorateGeoMapChart
              title="خريطة توزيع المتاجر بالمحافظات اليمنية"
              data={data.stores_by_governorate}
              unitLabel="متجر"
            />
            <StackedBarChart
              title="حالات المتاجر بين المحافظات"
              data={data.stores_status_by_governorate}
              seriesLabels={['معتمد', 'قيد المراجعة', 'مرفوض']}
            />
          </section>
        </>
      ) : null}

      {subTab === 'products' ? (
        <>
          <section className="nataj-analytics-charts-grid">
            <HorizontalBarChart
              title="المنتجات الأكثر طلبًا وإعجابًا ومشاهدة"
              data={data.top_products_activity}
              unitLabel="تفاعل"
            />
            <LineAreaChart
              title="نمو المنتجات والطلبات"
              data={data.products_orders_growth}
              primaryLabel="المنتجات"
              secondaryLabel="الطلبات"
            />
          </section>

          <section className="nataj-analytics-charts-grid">
            <DonutDistributionChart
              title="توزيع حالات المنتجات"
              data={data.product_status_distribution}
            />
            <GroupedBarChart
              title="طلبات بعروض مقابل بدون عروض"
              data={data.offers_vs_regular_orders}
              seriesLabels={['بعروض', 'بدون عروض']}
            />
          </section>
        </>
      ) : null}
    </div>
  );
}
