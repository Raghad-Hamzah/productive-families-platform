import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { BellIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from '../services/notificationsService';
import './commercePages.css';

function resolveNotificationTarget(notif: NotificationItem): string | null {
  const type = (notif.related_object_type ?? '').toLowerCase();
  const id = notif.related_object_id;
  if (type === 'order') {
    if (notif.store_id) return `/store/${notif.store_id}/orders`;
    return id ? `/orders/${id}` : '/orders';
  }
  if (type === 'conversation' || type === 'message') {
    if (notif.store_id) {
      return id
        ? `/store/${notif.store_id}/messages?conversation=${id}`
        : `/store/${notif.store_id}/messages`;
    }
    return id ? `/messages?conversation=${id}` : '/messages';
  }
  if (type === 'store' && id) return `/stores/${id}`;
  if (type === 'product' && id) return `/products/${id}`;
  if (type === 'campaign') return '/campaign';
  return null;
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const notifsQuery = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: listNotifications,
  });

  const markOneMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const rawItems = notifsQuery.data ?? [];
  const items = Array.from(
    new Map(rawItems.map((n) => [n.id, n])).values(),
  );
  const hasUnread = items.some((n) => !n.is_read);

  async function handleOpenNotification(notif: NotificationItem) {
    if (!notif.is_read) {
      try {
        await markOneMutation.mutateAsync(notif.id);
      } catch {
        // continue navigation
      }
    }
    const target = resolveNotificationTarget(notif);
    if (target) {
      navigate(target);
    }
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />
      <main className="nataj-page-container nataj-commerce-stack">
        <header className="nataj-subpage-header">
          <div className="nataj-subpage-title-row">
            <div className="nataj-subpage-heading">
              <BellIcon size={28} />
              <h1>الإشعارات</h1>
            </div>
            <div className="nataj-subpage-divider" aria-hidden="true" />
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {hasUnread ? (
              <button
                type="button"
                className="nataj-olive-pill"
                disabled={markAllMutation.isPending}
                onClick={() => markAllMutation.mutate()}
              >
                تحديد الكل كمقروء
              </button>
            ) : null}
            <BackButton fallbackTo="/" label="العودة" />
          </div>
        </header>

        {notifsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل الإشعارات..." />
        ) : notifsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل الإشعارات حاليًا."
            onRetry={() => void notifsQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <section className="nataj-commerce-card">
            <EmptyState
              title="لا توجد إشعارات بعد"
              description="ستصلك هنا تنبيهات الطلبات والرسائل وحالة المتجر والعروض."
            />
          </section>
        ) : (
          <div className="nataj-commerce-stack">
            {items.map((notif) => (
              <button
                key={notif.id}
                type="button"
                className={`nataj-notif-item${notif.is_read ? '' : ' is-unread'}`}
                onClick={() => void handleOpenNotification(notif)}
              >
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      marginBottom: '0.25rem',
                    }}
                  >
                    {!notif.is_read ? (
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          backgroundColor: '#3d6e4c',
                          display: 'inline-block',
                        }}
                        aria-hidden="true"
                      />
                    ) : null}
                    <strong style={{ color: '#1f2b1f', fontSize: '0.98rem' }}>
                      {notif.title}
                    </strong>
                  </div>
                  <p style={{ margin: 0, color: '#4b5046', fontSize: '0.9rem' }}>
                    {notif.body}
                  </p>
                </div>
                <span style={{ color: '#778073', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                  {notif.created_at
                    ? new Date(notif.created_at).toLocaleString('ar-YE', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
