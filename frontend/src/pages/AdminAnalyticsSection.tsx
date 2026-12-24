import { useQuery } from '@tanstack/react-query';
import {
  AiRecommendationsList,
  DonutDistributionChart,
  HorizontalBarChart,
} from '../components/AnalyticsCharts';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getAdminAnalytics } from '../services/analyticsService';
import './analyticsPages.css';

export function AdminAnalyticsSection() {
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

  return (
    <div className="nataj-analytics-container">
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
          <span>المتاجر المعتمدة</span>
          <strong>{data.approved_stores}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي المنتجات</span>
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

      <section className="nataj-analytics-charts-grid">
        <HorizontalBarChart
          title="توزع المتاجر حسب المحافظات"
          data={data.stores_by_governorate}
          unitLabel="متجر"
        />
        <DonutDistributionChart
          title="توزع المنتجات حسب التصنيفات"
          data={data.products_by_category}
        />
      </section>

      <HorizontalBarChart
        title="أكثر المتاجر تفاعلًا على المنصة"
        data={data.top_stores}
      />

      <AiRecommendationsList
        title="توصيات المنصة الذكية للإدارة"
        summary={data.insights_summary}
        recommendations={data.recommendations}
      />
    </div>
  );
}
