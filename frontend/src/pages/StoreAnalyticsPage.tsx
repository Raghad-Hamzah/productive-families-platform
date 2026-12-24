import { useQuery } from '@tanstack/react-query';
import {
  AiRecommendationsList,
  DonutDistributionChart,
  HorizontalBarChart,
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
            <h1>نشاطات وتحليلات المتجر — {store?.name ?? ''}</h1>
            <p>
              متابعة الأداء الحقيقي والتفاعل والتوصيات الذكية لتطوير مبيعات
              متجرك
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
              aria-label="أرقام أداء المتجر"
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
                <span>الإعجابات</span>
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
            </section>

            <section className="nataj-analytics-charts-grid">
              <HorizontalBarChart
                title="المنتجات الأكثر إعجابًا وتفاعلًا"
                data={data.top_products}
                emptyMessage="ستظهر المنتجات الأكثر تفاعلًا هنا بمجرد تفاعل العملاء."
              />
              <DonutDistributionChart
                title="توزيع المنتجات حسب التصنيفات"
                data={data.category_distribution}
                emptyMessage="أضيفي منتجات في تصنيفات مختلفة لعرض التوزيع."
              />
            </section>

            <AiRecommendationsList
              title="توصيات الذكاء الاصطناعي لمتجرك"
              summary={data.insights_summary}
              recommendations={data.recommendations}
            />
          </>
        )}
      </main>
    </div>
  );
}
