import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { LineAreaChart } from '../components/AnalyticsCharts';
import {
  ClipboardOrdersIcon,
  PlusBoxIcon,
  StoreIcon,
  SupportIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getStoreAnalytics } from '../services/analyticsService';
import {
  EMPLOYEE_PERMISSION_LABELS,
  STORE_STATUS_LABELS,
} from './storeLabels';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';
import './analyticsPages.css';

export function StoreDashboardPage() {
  const {
    activeStoreId,
    isOwner,
    employeeAccess,
    storeQuery,
  } = useActiveStore();

  const employeePermissions = new Set(employeeAccess?.permissions ?? []);

  const analyticsQuery = useQuery({
    queryKey: ['stores', 'analytics', activeStoreId],
    queryFn: () => getStoreAnalytics(activeStoreId!),
    enabled: Boolean(activeStoreId),
    retry: false,
  });

  if (!activeStoreId) {
    return (
      <section className="dashboard-card">
        <EmptyState
          title="لا يوجد متجر مرتبط بحسابك بعد"
          description="أنشئي متجركِ الأول أو اقبلي دعوة عمل لتفعيل لوحة المتجر."
        />
        <div className="cta-row">
          <Link to="/stores/new" className="btn-primary">
            فتح متجر جديد
          </Link>
          <Link to="/store/my-work" className="btn-secondary">
            دعوات العمل الخاصة بي
          </Link>
        </div>
      </section>
    );
  }

  if (storeQuery.isLoading) {
    return <LoadingState label="جارٍ تحميل لوحة تحكم المتجر..." />;
  }

  if (storeQuery.isError || !storeQuery.data) {
    return (
      <ErrorState
        message="تعذر تحميل بيانات المتجر حاليًا."
        onRetry={() => void storeQuery.refetch()}
      />
    );
  }

  const store = storeQuery.data;
  const stats = analyticsQuery.data;

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container nataj-analytics-container">
        <header className="nataj-dash-header">
          <div className="nataj-dash-title-center" style={{ textAlign: 'right' }}>
            <h1>لوحة تحكم المتجر</h1>
            <p className="nataj-dash-store-meta">
              <span>لوحة المتجر: {store.name}</span>
              <span className={`status-badge ${store.status}`}>
                {STORE_STATUS_LABELS[store.status]}
              </span>
              <span className="role-pill">
                <StoreIcon size={14} />
                <span>{isOwner ? 'مالك المتجر' : 'موظف بالمتجر'}</span>
              </span>
            </p>
          </div>
        </header>

        {!isOwner ? (
          <section className="nataj-employee-perms-box">
            <strong>صلاحياتي في هذا المتجر</strong>
            <div className="filter-chips">
              {Array.from(employeePermissions).map((code) => (
                <span key={code} className="status-badge approved">
                  {EMPLOYEE_PERMISSION_LABELS[
                    code as keyof typeof EMPLOYEE_PERMISSION_LABELS
                  ] ?? code}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {/* بطاقات KPIs سريعة */}
        <section className="nataj-analytics-kpi-grid" aria-label="مؤشرات المتجر السريعة">
          <article className="nataj-analytics-kpi-card">
            <span>المنتجات النشطة</span>
            <strong>{stats?.active_products ?? 0}</strong>
          </article>
          <article className="nataj-analytics-kpi-card">
            <span>الطلبات قيد الانتظار</span>
            <strong>{stats?.pending_orders ?? 0}</strong>
          </article>
          <article className="nataj-analytics-kpi-card">
            <span>المتابعون</span>
            <strong>{stats?.followers_count ?? store.followers_count ?? 0}</strong>
          </article>
          <article className="nataj-analytics-kpi-card">
            <span>الإعجابات</span>
            <strong>{stats?.likes_count ?? store.likes_count ?? 0}</strong>
          </article>
        </section>

        {/* اختصارات سريعة */}
        <section
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.7rem',
          }}
          aria-label="اختصارات سريعة"
        >
          {(isOwner || employeePermissions.has('manage_products')) ? (
            <Link
              to={`/store/${store.id}/products/new`}
              className="nataj-olive-pill"
            >
              <PlusBoxIcon size={18} />
              <span>إضافة منتج جديد</span>
            </Link>
          ) : null}

          {(isOwner || employeePermissions.has('manage_orders')) ? (
            <Link
              to={`/store/${store.id}/orders`}
              className="nataj-sage-pill"
            >
              <ClipboardOrdersIcon size={18} />
              <span>عرض الطلبات</span>
            </Link>
          ) : null}

          <Link to={`/store/${store.id}/support`} className="nataj-sage-pill">
            <SupportIcon size={18} />
            <span>دعم الإدارة</span>
          </Link>
        </section>

        {/* نبض المتجر خلال آخر 7 أيام */}
        <LineAreaChart
          title="نبض المتجر ونمو الطلبات خلال الفترة الأخيرة"
          data={stats?.orders_trend ?? []}
          primaryLabel="الطلبات"
          emptyMessage="سيظهر منحنى نشاط المتجر بمجرد استلام الطلبات."
        />
      </main>
    </div>
  );
}
