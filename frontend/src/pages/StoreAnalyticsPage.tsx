import { useQuery } from '@tanstack/react-query';
import {
  ActivityHeatmapChart,
  DonutDistributionChart,
  GroupedBarChart,
  HorizontalBarChart,
  LineAreaChart,
} from '../components/AnalyticsCharts';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getStoreAnalytics } from '../services/analyticsService';
import { useActiveStore } from './useActiveStore';
import './analyticsPages.css';

export function StoreAnalyticsPage() {
  const { activeStoreId, storeQuery } = useActiveStore();

  const analyticsQuery = useQuery({
    queryKey: ['stores', 'analytics', activeStoreId],
    queryFn: () => getStoreAnalytics(activeStoreId!),
    enabled: Boolean(activeStoreId),
    retry: false,
  });

  if (!activeStoreId || storeQuery.isPending) {
    return <LoadingState label="جارٍ تحميل بيانات المتجر..." />;
  }

  const store = storeQuery.data;
  const data = analyticsQuery.data;

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-analytics-container">
        <header className="nataj-analytics-header">
          <div>
            <h1>نشاطات المتجر — {store?.name ?? ''}</h1>
            <p>
              متابعة تفاعل العملاء ونمو الطلبات وأداء المنتجات والعروض وأوقات الذروة
            </p>
          </div>
          <BackButton to={`/store/${activeStoreId}`} label="العودة للوحة المتجر" />
        </header>

        {analyticsQuery.isPending ? (
          <LoadingState label="جارٍ تحليل بيانات وإحصائيات المتجر..." />
        ) : analyticsQuery.isError || !data ? (
          <ErrorState
            message="تعذر تحميل تحليلات المتجر حاليًا."
            onRetry={() => void analyticsQuery.refetch()}
          />
        ) : (
          <>
            <section
              className="nataj-analytics-kpi-grid"
              aria-label="مؤشرات أداء المتجر"
            >
              <article className="nataj-analytics-kpi-card">
                <span>المنتجات النشطة</span>
                <strong>{data.active_products}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>المتابعون</span>
                <strong>{data.followers_count || store?.followers_count || 0}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>إجمالي الإعجابات</span>
                <strong>{data.likes_count || store?.likes_count || 0}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>العروض النشطة</span>
                <strong>{data.active_offers}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>الحملات المشاركة</span>
                <strong>{data.participating_campaigns}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>إجمالي الطلبات</span>
                <strong>{data.total_orders}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>الطلبات المكتملة</span>
                <strong>{data.completed_orders}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>الطلبات المرفوضة</span>
                <strong>{data.rejected_orders}</strong>
              </article>
            </section>

            <section className="nataj-analytics-charts-grid">
              <LineAreaChart
                title="نمو طلبات المتجر"
                data={data.orders_trend}
                primaryLabel="الطلبات"
              />
              <DonutDistributionChart
                title="توزيع حالات الطلبات"
                data={data.order_status_distribution}
                emptyMessage="ستظهر حالات الطلبات بمجرد استلام طلبات جديدة."
              />
            </section>

            <section className="nataj-analytics-charts-grid">
              <HorizontalBarChart
                title="المنتجات الأكثر طلبًا"
                data={data.top_products}
                unitLabel="طلب"
                emptyMessage="ستظهر المنتجات الأكثر طلبًا هنا بمجرد إتمام الطلبات."
              />
              <HorizontalBarChart
                title="المنتجات الأكثر إعجابًا"
                data={data.top_liked_products}
                unitLabel="إعجاب"
                emptyMessage="ستظهر المنتجات الأكثر إعجابًا هنا بمجرد تفاعل العملاء."
              />
            </section>

            <section className="nataj-analytics-charts-grid">
              <GroupedBarChart
                title="مقارنة أداء العروض مقابل المنتجات العادية"
                data={data.offers_comparison}
                seriesLabels={['بعروض', 'عادي']}
              />
              <ActivityHeatmapChart
                title="أوقات الذروة والتفاعل على المتجر"
                cells={data.peak_hours_heatmap}
              />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
