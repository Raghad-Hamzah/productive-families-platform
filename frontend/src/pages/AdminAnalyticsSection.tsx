import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AiRecommendationsList,
  DonutDistributionChart,
  HorizontalBarChart,
} from '../components/AnalyticsCharts';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getAdminAnalytics } from '../services/analyticsService';
import './analyticsPages.css';

type AdminAnalyticsSubTab =
  | 'overview'
  | 'users'
  | 'stores'
  | 'products'
  | 'engagement';

const ANALYTICS_SUB_TABS: Array<{ id: AdminAnalyticsSubTab; label: string }> = [
  { id: 'overview', label: 'ملخص المنصة والتوصيات' },
  { id: 'users', label: 'إحصائيات المستخدمين' },
  { id: 'stores', label: 'إحصائيات المتاجر' },
  { id: 'products', label: 'المنتجات والعروض' },
  { id: 'engagement', label: 'التفاعل والمنسّق الذكي' },
];

export function AdminAnalyticsSection() {
  const [subTab, setSubTab] = useState<AdminAnalyticsSubTab>('overview');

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

  const engagementChart = [
    { label: 'المتابعات', value: data.total_follows },
    { label: 'الإعجابات', value: data.total_likes },
    { label: 'الطلبات', value: data.total_orders },
    { label: 'جلسات المنسّق الذكي', value: data.total_coordinator_sessions },
  ];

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

      {subTab === 'overview' ? (
        <>
          <section
            className="nataj-analytics-kpi-grid"
            aria-label="ملخص إحصائيات المنصة العام"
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
              <span>المتاجر المعتمدة</span>
              <strong>{data.approved_stores}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>المنتجات النشطة</span>
              <strong>{data.total_products}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>العروض النشطة</span>
              <strong>{data.active_offers}</strong>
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
        </>
      ) : null}

      {subTab === 'users' ? (
        <>
          <section
            className="nataj-analytics-kpi-grid"
            aria-label="إحصائيات المستخدمين"
          >
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي المستخدمين المسجلين</span>
              <strong>{data.total_users}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي المتابعات للمتاجر</span>
              <strong>{data.total_follows}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي الإعجابات بالمنتجات</span>
              <strong>{data.total_likes}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>جلسات المنسّق الذكي</span>
              <strong>{data.total_coordinator_sessions}</strong>
            </article>
          </section>

          <HorizontalBarChart
            title="ملخص نشاط المستخدمين على المنصة"
            data={[
              { label: 'المستخدمون المسجلون', value: data.total_users },
              { label: 'المتابعات', value: data.total_follows },
              { label: 'الإعجابات', value: data.total_likes },
              { label: 'جلسات المنسّق', value: data.total_coordinator_sessions },
            ]}
          />
        </>
      ) : null}

      {subTab === 'stores' ? (
        <>
          <section
            className="nataj-analytics-kpi-grid"
            aria-label="إحصائيات المتاجر"
          >
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي المتاجر</span>
              <strong>{data.total_stores}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>المتاجر المعتمدة</span>
              <strong>{data.approved_stores}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>قيد المراجعة</span>
              <strong>{data.pending_stores}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>المتاجر المرفوضة</span>
              <strong>{data.rejected_stores}</strong>
            </article>
          </section>

          <section className="nataj-analytics-charts-grid">
            <DonutDistributionChart
              title="توزيع المتاجر حسب الحالة"
              data={storeStatusChart}
              emptyMessage="لا توجد بيانات متاجر كافية بعد."
            />
            <HorizontalBarChart
              title="توزيع المتاجر حسب المحافظات"
              data={data.stores_by_governorate}
              unitLabel="متجر"
            />
          </section>

          <HorizontalBarChart
            title="أكثر المتاجر تفاعلًا على المنصة"
            data={data.top_stores}
          />
        </>
      ) : null}

      {subTab === 'products' ? (
        <>
          <section
            className="nataj-analytics-kpi-grid"
            aria-label="إحصائيات المنتجات والعروض"
          >
            <article className="nataj-analytics-kpi-card">
              <span>المنتجات النشطة</span>
              <strong>{data.total_products}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>العروض النشطة</span>
              <strong>{data.active_offers}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>الحملات الموسمية النشطة</span>
              <strong>{data.active_campaigns}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>البلاغات المفتوحة</span>
              <strong>{data.open_reports}</strong>
            </article>
          </section>

          <DonutDistributionChart
            title="توزيع المنتجات حسب التصنيفات"
            data={data.products_by_category}
          />
        </>
      ) : null}

      {subTab === 'engagement' ? (
        <>
          <section
            className="nataj-analytics-kpi-grid"
            aria-label="إحصائيات التفاعل والمنسّق الذكي"
          >
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي المتابعات</span>
              <strong>{data.total_follows}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي الإعجابات</span>
              <strong>{data.total_likes}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>إجمالي الطلبات</span>
              <strong>{data.total_orders}</strong>
            </article>
            <article className="nataj-analytics-kpi-card">
              <span>جلسات المنسّق الذكي</span>
              <strong>{data.total_coordinator_sessions}</strong>
            </article>
          </section>

          <section className="nataj-analytics-charts-grid">
            <HorizontalBarChart
              title="مؤشرات التفاعل والمنسّق الذكي"
              data={engagementChart}
            />
            <HorizontalBarChart
              title="أكثر المتاجر تفاعلًا على المنصة"
              data={data.top_stores}
            />
          </section>
        </>
      ) : null}
    </div>
  );
}
