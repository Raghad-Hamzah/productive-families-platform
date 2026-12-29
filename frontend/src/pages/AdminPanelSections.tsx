import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AiRecommendationsList,
  DonutDistributionChart,
  HorizontalBarChart,
  LineAreaChart,
  RankedBarChart,
} from '../components/AnalyticsCharts';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { getAdminAnalytics } from '../services/analyticsService';
import {
  listAdminOffers,
  listAdminOrders,
  listAdminProducts,
  listAdminStoreEmployees,
  sendAdminNotice,
} from '../services/adminService';
import { formatCurrencyArabic } from '../services/catalogService';
import { listNotifications } from '../services/notificationsService';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../services/ordersService';
import { extractSubmissionError } from '../utils/formErrors';
import './analyticsPages.css';

export function AdminOverviewSection() {
  const analyticsQuery = useQuery({
    queryKey: ['admin', 'analytics'],
    queryFn: getAdminAnalytics,
    retry: false,
  });

  if (analyticsQuery.isPending) {
    return <LoadingState label="جارٍ تحميل نظرة عامة على المنصة..." />;
  }

  const data = analyticsQuery.data;
  if (!data) {
    return (
      <EmptyState
        title="تعذر تحميل مؤشرات المنصة"
        description="يرجى إعادة المحاولة لاحقًا."
      />
    );
  }

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid" aria-label="مؤشرات المنصة الرئيسية">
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
      </section>

      <section className="nataj-analytics-charts-grid">
        <LineAreaChart
          title="نمو المستخدمين والمتاجر والطلبات"
          data={data.platform_growth}
          primaryLabel="نمو المنصة"
        />
        <DonutDistributionChart
          title="توزيع حالات الطلبات"
          data={data.order_status_distribution}
        />
      </section>

      <AiRecommendationsList
        title="التوصيات الذكية للإدارة"
        summary={data.insights_summary}
        recommendations={data.recommendations}
      />
    </div>
  );
}

export function AdminProductsSection() {
  const [search, setSearch] = useState('');
  const productsQuery = useQuery({
    queryKey: ['admin', 'products', search],
    queryFn: () => listAdminProducts(search),
    retry: false,
  });

  const products = productsQuery.data ?? [];
  const activeCount = products.filter((p) => p.is_active).length;
  const lowStockCount = products.filter((p) => p.quantity <= 2).length;
  const totalLikes = products.reduce((sum, p) => sum + p.likes_count, 0);

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid">
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي المنتجات</span>
          <strong>{products.length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>منتجات نشطة</span>
          <strong>{activeCount}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>مخزون منخفض</span>
          <strong>{lowStockCount}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي الإعجابات</span>
          <strong>{totalLikes}</strong>
        </article>
      </section>

      <HorizontalBarChart
        title="أعلى المنتجات تفاعلًا وإعجابًا"
        data={products
          .slice()
          .sort((a, b) => b.likes_count - a.likes_count)
          .slice(0, 6)
          .map((p) => ({ label: p.name, value: p.likes_count }))}
        unitLabel="إعجاب"
      />

      <div className="nataj-beige-search-pill" style={{ maxWidth: '380px' }}>
        <input
          type="search"
          aria-label="ابحث في منتجات المنصة"
          placeholder="ابحث باسم المنتج أو المتجر..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <section className="nataj-table-card">
        {productsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل منتجات المنصة..." />
        ) : products.length === 0 ? (
          <EmptyState
            title="لا توجد منتجات مطابقة"
            description="ستظهر هنا جميع منتجات الأسر المنتجة في المنصة."
          />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>المتجر</th>
                  <th>التصنيف</th>
                  <th>السعر</th>
                  <th>المخزون</th>
                  <th>الحالة</th>
                  <th>عرض</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td>
                    <td>{p.store_name}</td>
                    <td>{p.category_name}</td>
                    <td>{p.price} {formatCurrencyArabic(p.currency)}</td>
                    <td>{p.quantity}</td>
                    <td>
                      <span className={`status-badge ${p.is_active ? 'active' : 'rejected'}`}>
                        {p.is_active ? 'نشط' : 'موقوف'}
                      </span>
                    </td>
                    <td>
                      <Link to={`/products/${p.id}`} className="nataj-sage-pill" style={{ padding: '0.25rem 0.65rem', fontSize: '0.8rem' }}>
                        معاينة
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminOffersSection() {
  const offersQuery = useQuery({
    queryKey: ['admin', 'offers'],
    queryFn: listAdminOffers,
    retry: false,
  });

  const offers = offersQuery.data ?? [];
  const activeOffers = offers.filter((o) => o.status === 'active').length;

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid">
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي العروض</span>
          <strong>{offers.length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>عروض مفعّلة</span>
          <strong>{activeOffers}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>عروض بالريال اليمني</span>
          <strong>{offers.filter((o) => o.currency === 'YER').length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>عروض بالريال السعودي</span>
          <strong>{offers.filter((o) => o.currency === 'SAR').length}</strong>
        </article>
      </section>

      <DonutDistributionChart
        title="توزيع العروض حسب العملة"
        data={[
          { label: 'ريال يمني', value: offers.filter((o) => o.currency === 'YER').length },
          { label: 'ريال سعودي', value: offers.filter((o) => o.currency === 'SAR').length },
        ].filter((d) => d.value > 0)}
      />

      <section className="nataj-table-card">
        {offersQuery.isPending ? (
          <LoadingState label="جارٍ تحميل العروض الترويجية..." />
        ) : offers.length === 0 ? (
          <EmptyState
            title="لا توجد عروض ترويجية حاليًا"
            description="ستظهر هنا العروض المفعّلة من قبل المتاجر."
          />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th>العرض</th>
                  <th>المتجر</th>
                  <th>السعر الأصلي</th>
                  <th>سعر العرض</th>
                  <th>تاريخ الانتهاء</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((o) => (
                  <tr key={o.id}>
                    <td><strong>{o.title}</strong></td>
                    <td>{o.store_name}</td>
                    <td>{o.original_price} {formatCurrencyArabic(o.currency)}</td>
                    <td style={{ color: '#244b22', fontWeight: 700 }}>
                      {o.discount_price} {formatCurrencyArabic(o.currency)}
                    </td>
                    <td>{o.ends_at ? new Date(o.ends_at).toLocaleDateString('ar-YE') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminProductEngagementSection() {
  const analyticsQuery = useQuery({
    queryKey: ['admin', 'analytics'],
    queryFn: getAdminAnalytics,
    retry: false,
  });

  const data = analyticsQuery.data;
  if (analyticsQuery.isPending) {
    return <LoadingState label="جارٍ تحميل مؤشرات تفاعل المنتجات..." />;
  }
  if (!data) {
    return <EmptyState title="لا توجد بيانات تفاعل متاحة حاليًا" description="" />;
  }

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid">
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي الإعجابات</span>
          <strong>{data.total_likes}</strong>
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
          <span>البلاغات المفتوحة</span>
          <strong>{data.open_reports}</strong>
        </article>
      </section>

      <HorizontalBarChart
        title="المنتجات والتصنيفات الأكثر تفاعلًا وإعجابًا"
        data={data.top_products_activity}
        unitLabel="تفاعل"
      />
    </div>
  );
}

export function AdminStoreEngagementSection() {
  const analyticsQuery = useQuery({
    queryKey: ['admin', 'analytics'],
    queryFn: getAdminAnalytics,
    retry: false,
  });

  const data = analyticsQuery.data;
  if (analyticsQuery.isPending) {
    return <LoadingState label="جارٍ تحميل مؤشرات تفاعل المتاجر..." />;
  }
  if (!data) {
    return <EmptyState title="لا توجد بيانات تفاعل متاجر بعد" description="" />;
  }

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid">
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي المتابعات</span>
          <strong>{data.total_follows}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي الإعجابات</span>
          <strong>{data.total_likes}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>المتاجر المعتمدة</span>
          <strong>{data.approved_stores}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>المتاجر الموثّقة</span>
          <strong>{data.verified_stores}</strong>
        </article>
      </section>

      <RankedBarChart
        title="أعلى المتاجر تفاعلًا وطلبًا على المنصة"
        data={data.top_stores}
        unitLabel="تفاعل"
      />
    </div>
  );
}

export function AdminOrdersSection() {
  const [statusFilter, setStatusFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['admin', 'orders', statusFilter, currencyFilter],
    queryFn: () =>
      listAdminOrders({
        status: statusFilter || undefined,
        currency: currencyFilter || undefined,
      }),
    retry: false,
  });

  const orders = ordersQuery.data ?? [];
  const yerOrders = orders.filter((o) => o.currency === 'YER').length;
  const sarOrders = orders.filter((o) => o.currency === 'SAR').length;
  const pendingOrders = orders.filter((o) => o.status === 'pending').length;

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid">
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي الطلبات</span>
          <strong>{orders.length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>طلبات قيد الانتظار</span>
          <strong>{pendingOrders}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>طلبات بالريال اليمني (YER)</span>
          <strong>{yerOrders}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>طلبات بالريال السعودي (SAR)</span>
          <strong>{sarOrders}</strong>
        </article>
      </section>

      <DonutDistributionChart
        title="توزيع طلبات المنصة حسب العملة"
        data={[
          { label: 'ريال يمني (YER)', value: yerOrders },
          { label: 'ريال سعودي (SAR)', value: sarOrders },
        ].filter((d) => d.value > 0)}
      />

      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
        <select
          aria-label="تصفية الطلبات حسب الحالة"
          className="nataj-pill-input"
          style={{ maxWidth: '220px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">جميع الحالات</option>
          <option value="pending">قيد الانتظار</option>
          <option value="accepted">مقبول</option>
          <option value="preparing">قيد التجهيز</option>
          <option value="ready">جاهز</option>
          <option value="completed">مكتمل</option>
          <option value="rejected">مرفوض</option>
          <option value="cancelled">ملغي</option>
        </select>

        <select
          aria-label="تصفية الطلبات حسب العملة"
          className="nataj-pill-input"
          style={{ maxWidth: '200px' }}
          value={currencyFilter}
          onChange={(e) => setCurrencyFilter(e.target.value)}
        >
          <option value="">جميع العملات</option>
          <option value="YER">ريال يمني (YER)</option>
          <option value="SAR">ريال سعودي (SAR)</option>
        </select>
      </div>

      <section className="nataj-table-card">
        {ordersQuery.isPending ? (
          <LoadingState label="جارٍ تحميل طلبات المنصة..." />
        ) : orders.length === 0 ? (
          <EmptyState
            title="لا توجد طلبات مطابقة"
            description="ستظهر هنا طلبات المنصة بالريال اليمني والسعودي بشكل منفصل."
          />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th>رقم الطلب</th>
                  <th>المتجر</th>
                  <th>العميل</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((ord) => (
                  <tr key={ord.id}>
                    <td><strong>{ord.order_number}</strong></td>
                    <td>{ord.store_name}</td>
                    <td>{ord.customer_name}</td>
                    <td>
                      {Number(ord.total_amount).toLocaleString('en-US')}{' '}
                      {formatCurrencyArabic(ord.currency)}
                    </td>
                    <td>
                      <span className="status-badge active">
                        {ORDER_STATUS_LABELS[ord.status as OrderStatus] ?? ord.status}
                      </span>
                    </td>
                    <td>
                      {ord.created_at
                        ? new Date(ord.created_at).toLocaleDateString('ar-YE')
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminStoreEmployeesSection() {
  const employeesQuery = useQuery({
    queryKey: ['admin', 'store-employees'],
    queryFn: listAdminStoreEmployees,
    retry: false,
  });

  const rows = employeesQuery.data ?? [];

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-analytics-kpi-grid">
        <article className="nataj-analytics-kpi-card">
          <span>إجمالي الموظفين والدعوات</span>
          <strong>{rows.length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>موظفون نشطون</span>
          <strong>{rows.filter((r) => r.employment_status === 'active').length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>دعوات معلّقة</span>
          <strong>{rows.filter((r) => r.employment_status === 'pending').length}</strong>
        </article>
        <article className="nataj-analytics-kpi-card">
          <span>منتهية / موقوفة</span>
          <strong>
            {rows.filter((r) => r.employment_status !== 'active' && r.employment_status !== 'pending').length}
          </strong>
        </article>
      </section>

      <section className="nataj-table-card">
        {employeesQuery.isPending ? (
          <LoadingState label="جارٍ تحميل موظفي المتاجر والدعوات..." />
        ) : rows.length === 0 ? (
          <EmptyState
            title="لا توجد سجلات موظفين بعد"
            description="ستظهر هنا دعوات وموظفو جميع متاجر الأسر المنتجة."
          />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th>الموظف</th>
                  <th>البريد الإلكتروني</th>
                  <th>المتجر</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.user_name}</strong></td>
                    <td dir="ltr">{r.user_email}</td>
                    <td>{r.store_name}</td>
                    <td>
                      <span className="status-badge active">{r.employment_status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminNotificationsSection({
  onBanner,
}: {
  onBanner: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [targetType, setTargetType] = useState<'user' | 'store'>('user');
  const [targetId, setTargetId] = useState('');
  const [context, setContext] = useState<'general' | 'support' | 'verification'>('general');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const notifsQuery = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: listNotifications,
    retry: false,
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      sendAdminNotice({
        ...(targetType === 'user'
          ? { user_id: Number(targetId) }
          : { store_id: Number(targetId) }),
        title: title.trim(),
        body: body.trim(),
        context,
      }),
    onSuccess: async () => {
      setTitle('');
      setBody('');
      setTargetId('');
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      onBanner('تم إرسال بطاقة الإشعار الإداري (ADMIN_NOTICE) بنجاح.');
    },
    onError: (err) => {
      setFormError(
        extractSubmissionError(err, 'تعذر إرسال الإشعار الإداري حاليًا.').message,
      );
    },
  });

  function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    if (!Number.isInteger(Number(targetId)) || Number(targetId) <= 0) {
      setFormError('يرجى إدخال معرّف مستخدم أو متجر صحيح.');
      return;
    }
    if (!title.trim() || !body.trim()) {
      setFormError('يرجى إدخال عنوان ونص الإشعار.');
      return;
    }
    sendMutation.mutate();
  }

  const items = notifsQuery.data ?? [];

  return (
    <div className="nataj-analytics-container">
      <section className="nataj-table-card" style={{ padding: '1.1rem' }}>
        <h2 style={{ margin: '0 0 0.75rem', color: '#244b22', fontSize: '1.1rem' }}>
          إرسال بطاقة إشعار إداري موجّه (ADMIN_NOTICE)
        </h2>

        {formError ? (
          <div className="form-banner-error" role="alert">
            {formError}
          </div>
        ) : null}

        <form className="form-stack" onSubmit={handleSend} noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.65rem' }}>
            <div className="form-field">
              <label htmlFor="admin_notice_target_type">الجهة المستهدفة</label>
              <select
                id="admin_notice_target_type"
                className="nataj-pill-input"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as 'user' | 'store')}
              >
                <option value="user">مستخدم (معرّف المستخدم)</option>
                <option value="store">متجر (معرّف المتجر)</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="admin_notice_target_id">المعرّف (ID)</label>
              <input
                id="admin_notice_target_id"
                type="number"
                min={1}
                className="nataj-pill-input"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="admin_notice_ctx">السياق</label>
              <select
                id="admin_notice_ctx"
                className="nataj-pill-input"
                value={context}
                onChange={(e) =>
                  setContext(e.target.value as 'general' | 'support' | 'verification')
                }
              >
                <option value="general">تنبيه عام</option>
                <option value="support">مرتبط بالدعم والمساعدة</option>
                <option value="verification">مرتبط بوثائق التحقق</option>
              </select>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="admin_notice_title">عنوان الإشعار</label>
            <input
              id="admin_notice_title"
              type="text"
              className="nataj-pill-input"
              placeholder="مثال: تحديث بخصوص وثيقة التحقق..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="admin_notice_body">نص الرسالة</label>
            <textarea
              id="admin_notice_body"
              rows={3}
              className="nataj-pill-input"
              style={{ borderRadius: '14px' }}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="nataj-olive-pill"
            disabled={sendMutation.isPending}
            style={{ alignSelf: 'flex-start' }}
          >
            {sendMutation.isPending ? 'جارٍ الإرسال...' : 'إرسال بطاقة الإشعار'}
          </button>
        </form>
      </section>

      <section className="nataj-table-card" style={{ padding: '1rem' }}>
        <h2 style={{ margin: '0 0 0.65rem', color: '#244b22', fontSize: '1.05rem' }}>
          آخر إشعارات الإدارة ({items.length})
        </h2>
        {items.length === 0 ? (
          <EmptyState
            title="لا توجد إشعارات إدارية حالية"
            description="ستظهر هنا تنبيهات النظام والطلبات المعلّقة."
          />
        ) : (
          <div className="nataj-commerce-stack" style={{ gap: '0.5rem' }}>
            {items.slice(0, 15).map((n) => (
              <div
                key={n.id}
                style={{
                  padding: '0.7rem 0.9rem',
                  borderRadius: '12px',
                  backgroundColor: n.is_read ? '#faf8f3' : '#eef5e9',
                  border: '1px solid #dfd9ca',
                }}
              >
                <strong style={{ color: '#244b22' }}>{n.title}</strong>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: '#4b5046' }}>
                  {n.body}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
