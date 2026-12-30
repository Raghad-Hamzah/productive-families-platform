import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { SupportIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { LoadingState } from '../components/LoadingState';
import { listNotifications } from '../services/notificationsService';
import {
  createSupportTicket,
  listMySupportTickets,
  SUPPORT_STATUS_LABELS,
} from '../services/supportService';
import { extractSubmissionError } from '../utils/formErrors';
import './commercePages.css';

const FAQ_ITEMS = [
  {
    q: 'كيف أطلب منتجات من أكثر من متجر أو بعملتين مختلفتين؟',
    a: 'تقوم سلة التسوق تلقائيًا بفصل المنتجات إلى مجموعات مستقلة حسب المتجر والعملة (ريال يمني أو ريال سعودي) دون خلط الأسعار، ويمكنك إتمام كل طلب على حدة أو دفعة واحدة.',
  },
  {
    q: 'كيف أستخدم التحويل البنكي عند إتمام الطلب؟',
    a: 'عند اختيار «التحويل البنكي» في صفحة إتمام الطلب، ستظهر لك حسابات المتجر البنكية مع زر نسخ رقم الحساب، ويمكنك إدخال رقم مرجع الحوالة أو رفع صورة الإيصال مباشرة.',
  },
  {
    q: 'كيف أوثّق متجري لتحصل صفحته على شارة التوثيق؟',
    a: 'من لوحة المتجر افتح قسم «وثائق التحقق» وارفع الهوية الوطنية أو الرخصة أو رابط حساباتك الرسمية، وسيقوم فريق الإدارة بمراجعتها واعتماد التوثيق.',
  },
  {
    q: 'كيف أستفيد من «المُنسّق الذكي — نتاج AI»؟',
    a: 'اكتب مناسبتك وميزانيتك ومنطقتك (أو استخدم الصوت أو صورة الإلهام عبر زر +)، وسيقوم المنسّق بترشيح باقة متكاملة من الأسر المنتجة القريبة مع إمكانية التثبيت والاستبدال.',
  },
];

export function SupportPage() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const storeIdParam = Number(searchParams.get('storeId') ?? 0);

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('orders');
  const [message, setMessage] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['support', 'my-tickets'],
    queryFn: listMySupportTickets,
    enabled: isAuthenticated,
    retry: false,
  });

  const adminNoticesQuery = useQuery({
    queryKey: ['notifications', 'admin-notices', 'support'],
    queryFn: listNotifications,
    enabled: isAuthenticated,
    retry: false,
  });

  const adminNotices = (adminNoticesQuery.data ?? []).filter((n) => {
    if ((n.notification_type ?? '').toLowerCase() !== 'admin_notice') {
      return false;
    }
    const ctx = (n.context ?? '').toLowerCase();
    return !ctx || ctx === 'support' || ctx === 'general';
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createSupportTicket({
        subject: subject.trim(),
        category,
        message: message.trim(),
        ...(storeIdParam > 0 ? { store_id: storeIdParam } : {}),
      }),
    onSuccess: async () => {
      setSubject('');
      setMessage('');
      setSubmitError(null);
      setSubmitSuccess('تم إرسال تذكرة الدعم بنجاح! سيتابعها فريق نتاج قريبًا.');
      await queryClient.invalidateQueries({ queryKey: ['support', 'my-tickets'] });
    },
    onError: (err) => {
      setSubmitError(
        extractSubmissionError(err, 'تعذر إرسال تذكرة الدعم حاليًا.').message,
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);
    if (!subject.trim() || !message.trim()) {
      setSubmitError('يرجى إدخال عنوان المشكلة وتفاصيلها.');
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <SupportIcon size={28} />
              <h1>الدعم والمساعدة</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>
          <BackButton
            fallbackTo={storeIdParam > 0 ? `/store/${storeIdParam}` : '/profile/settings'}
            label="العودة"
          />
        </header>

        {adminNotices.length > 0 ? (
          <section className="nataj-commerce-card" aria-label="إشعارات ورسائل إدارة نتاج">
            <div className="nataj-commerce-card-head">
              <h2>تنبيهات ورسائل رسمية من إدارة نتاج</h2>
            </div>
            <div className="nataj-commerce-stack" style={{ gap: '0.55rem' }}>
              {adminNotices.map((notice) => (
                <article
                  key={notice.id}
                  style={{
                    padding: '0.75rem 0.95rem',
                    borderRadius: '12px',
                    backgroundColor: '#f3f8ef',
                    border: '1px solid #c6dab9',
                  }}
                >
                  <strong style={{ color: '#244b22', display: 'block' }}>
                    {notice.title}
                  </strong>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', color: '#454e41' }}>
                    {notice.body}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {/* FAQ Accordion */}
        <section className="nataj-commerce-card" aria-label="الأسئلة الشائعة">
          <div className="nataj-commerce-card-head">
            <h2>الأسئلة الشائعة</h2>
          </div>
          <div className="nataj-commerce-stack" style={{ gap: '0.55rem' }}>
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="nataj-faq-item">
                  <button
                    type="button"
                    className="nataj-faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen ? <div className="nataj-faq-body">{item.a}</div> : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Submit Support Ticket */}
        <section className="nataj-commerce-card" aria-label="إرسال تذكرة دعم">
          <div className="nataj-commerce-card-head">
            <h2>إرسال تذكرة دعم فني</h2>
            <span style={{ fontSize: '0.84rem', color: '#5b6157' }}>
              أو تواصل عبر البريد: support@nataj.local
            </span>
          </div>

          {submitSuccess ? (
            <div className="form-banner-success" role="status">
              {submitSuccess}
            </div>
          ) : null}

          {submitError ? (
            <div className="form-banner-error" role="alert">
              {submitError}
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="support_category">تصنيف التذكرة</label>
              <select
                id="support_category"
                className="nataj-pill-input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="orders">الطلبات والتوصيل</option>
                <option value="payments">التحويل البنكي والمدفوعات</option>
                <option value="store_verification">توثيق وإدارة المتاجر</option>
                <option value="account">الحساب وتسجيل الدخول</option>
                <option value="technical">مشكلة تقنية</option>
                <option value="other">استفسار آخر</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="support_subject">موضوع التذكرة</label>
              <input
                id="support_subject"
                type="text"
                className="nataj-pill-input"
                placeholder="مثال: استفسار حول حالة الطلب..."
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="support_message">تفاصيل المشكلة أو الاستفسار</label>
              <textarea
                id="support_message"
                rows={4}
                className="nataj-pill-input"
                style={{ borderRadius: '14px' }}
                placeholder="اشرح مشكلتك بوضوح لنتمكن من مساعدتك بسرعة..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="nataj-olive-pill"
              disabled={createMutation.isPending}
              style={{ alignSelf: 'flex-start' }}
            >
              {createMutation.isPending ? 'جارٍ الإرسال...' : 'إرسال التذكرة'}
            </button>
          </form>
        </section>

        {/* My Previous Tickets */}
        {isAuthenticated ? (
          <section className="nataj-commerce-card" aria-label="تذاكري السابقة">
            <div className="nataj-commerce-card-head">
              <h2>تذاكري السابقة</h2>
            </div>

            {ticketsQuery.isPending ? (
              <LoadingState label="جارٍ تحميل تذاكرك السابقة..." />
            ) : (ticketsQuery.data ?? []).length === 0 ? (
              <EmptyState
                title="لا توجد تذاكر دعم سابقة"
                description="عند إرسال أي تذكرة ستظهر هنا مع حالتها ورد فريق الإدارة."
              />
            ) : (
              <div className="nataj-commerce-stack">
                {(ticketsQuery.data ?? []).map((ticket) => (
                  <article
                    key={ticket.id}
                    style={{
                      border: '1px solid #e1d9ca',
                      borderRadius: '14px',
                      padding: '0.9rem 1rem',
                      backgroundColor: '#faf8f3',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        marginBottom: '0.35rem',
                      }}
                    >
                      <strong>
                        #{ticket.id} — {ticket.subject}
                      </strong>
                      <span className="status-badge active">
                        {SUPPORT_STATUS_LABELS[ticket.status]}
                      </span>
                    </div>
                    <p style={{ margin: '0 0 0.45rem', color: '#4b5046', fontSize: '0.9rem' }}>
                      {ticket.message}
                    </p>
                    {ticket.admin_reply ? (
                      <div
                        style={{
                          padding: '0.55rem 0.75rem',
                          borderRadius: '10px',
                          backgroundColor: '#eef6ea',
                          border: '1px solid #c9d9be',
                          fontSize: '0.88rem',
                        }}
                      >
                        <strong>رد فريق الدعم:</strong> {ticket.admin_reply}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </main>
    </div>
  );
}
