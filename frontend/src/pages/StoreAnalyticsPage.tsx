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

function formatCurrencyValue(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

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
              متابعة الأداء الحقيقي والمبيعات والتفاعل والتوصيات الذكية لتطوير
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
                <span>الطلبات المكتملة</span>
                <strong>{data.completed_orders}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>الطلبات المرفوضة</span>
                <strong>{data.rejected_orders}</strong>
              </article>
              <article className="nataj-analytics-kpi-card">
                <span>إجمالي الطلبات</span>
                <strong>{data.total_orders}</strong>
              </article>
            </section>

            <section
              className="nataj-analytics-sales-grid"
              aria-label="إجمالي المبيعات حسب العملة"
            >
              <article className="nataj-analytics-sales-card">
                <span>إجمالي المبيعات (ريال يمني)</span>
                <strong>
                  {formatCurrencyValue(data.total_order_value_yer)} ر.ي
                </strong>
              </article>
              <article className="nataj-analytics-sales-card is-sar">
                <span>إجمالي المبيعات (ريال سعودي)</span>
                <strong>
                  {formatCurrencyValue(data.total_order_value_sar)} ر.س
                </strong>
              </article>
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

            <DonutDistributionChart
              title="توزيع المنتجات حسب التصنيفات"
              data={data.category_distribution}
              emptyMessage="أضيفي منتجات في تصنيفات مختلفة لعرض التوزيع."
            />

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
