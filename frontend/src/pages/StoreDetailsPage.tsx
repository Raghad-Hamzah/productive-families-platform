import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  ArrowBackIcon,
  ChatIcon,
  ClipboardOrdersIcon,
  FollowPersonIcon,
  PinIcon,
  PlusBoxIcon,
  SettingsIcon,
  ShareIcon,
  StoreIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { getStoreById } from '../services/storesService';
import type { StoreStatus } from '../types/stores';

const STATUS_LABELS: Record<StoreStatus, string> = {
  approved: 'متجر معتمد',
  pending: 'قيد المراجعة',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export function StoreDetailsPage() {
  const { user } = useAuth();
  const { storeId } = useParams();
  const parsedId = Number(storeId);
  const isValidId = Number.isInteger(parsedId) && parsedId > 0;
  const [activeTab, setActiveTab] = useState<'products' | 'offers' | 'recommendations'>('products');
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', parsedId],
    queryFn: () => getStoreById(parsedId),
    enabled: isValidId,
  });

  if (!isValidId) {
    return <ErrorState message="معرّف المتجر المطلوب غير صالح." />;
  }

  if (storeQuery.isLoading) {
    return <LoadingState label="جارٍ تحميل بيانات المتجر..." />;
  }

  if (storeQuery.isError || !storeQuery.data) {
    return (
      <ErrorState
        message="تعذر تحميل صفحة المتجر."
        onRetry={() => {
          void storeQuery.refetch();
        }}
      />
    );
  }

  const store = storeQuery.data;
  const isOwner = Boolean(
    user && (user.ownedStoreIds.includes(store.id) || store.owner_id === user.id),
  );
  const employeeAccess = user?.employeeStores.find(
    (entry) => entry.storeId === store.id,
  );
  const isStoreMember = isOwner || Boolean(employeeAccess);
  const empPermissions = employeeAccess?.permissions ?? [];

  const canManageProducts =
    isOwner || empPermissions.includes('manage_products');
  const canManageOrders = isOwner || empPermissions.includes('manage_orders');
  const canReplyChats =
    isOwner || empPermissions.includes('reply_to_conversations');

  async function handleShareClick() {
    const shareUrl =
      typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setNoticeMessage('تم نسخ رابط المتجر للمشاركة.');
        return;
      }
    } catch {
      // Fallback notice when clipboard is restricted
    }
    setNoticeMessage('يمكنك مشاركة رابط هذه الصفحة مع عملائك.');
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <div className="nataj-store-utility-bar">
          <button
            type="button"
            className="nataj-circle-utility"
            aria-label="مشاركة المتجر"
            title="مشاركة المتجر"
            onClick={() => void handleShareClick()}
          >
            <ShareIcon size={22} />
          </button>

          <Link
            to="/stores"
            className="nataj-circle-utility"
            aria-label="الرجوع"
            title="العودة إلى قائمة المتاجر"
          >
            <ArrowBackIcon size={22} />
          </Link>
        </div>

        <section
          aria-label="تعريف المتجر"
          className="nataj-store-identity-hero"
        >
          {store.cover_image ? (
            <div className="nataj-store-cover-preview">
              <img src={store.cover_image} alt={`غلاف ${store.name}`} />
            </div>
          ) : null}

          <div className="nataj-store-identity-main">
            <div className="nataj-store-avatar-lg" aria-hidden="true">
              {store.logo ? (
                <img src={store.logo} alt={store.name} />
              ) : (
                store.name.trim().charAt(0) || <StoreIcon size={36} />
              )}
            </div>

            <span className="nataj-vertical-divider" aria-hidden="true" />

            <div className="nataj-store-title-meta">
              <h1>{store.name}</h1>

              {store.description ? (
                <p className="nataj-store-desc-lg">{store.description}</p>
              ) : null}

              <div className="nataj-store-badges-inline">
                <span className={`status-badge ${store.status}`}>
                  {STATUS_LABELS[store.status]}
                </span>

                {store.district_name || store.address ? (
                  <span className="nataj-store-loc-inline">
                    <PinIcon size={16} />
                    {[store.governorate_name, store.district_name, store.address]
                      .filter(Boolean)
                      .join(' — ')}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="nataj-store-metrics-row" aria-label="إحصائيات المتجر">
            <div className="nataj-metric-cell">
              <strong>—</strong>
              <span>الإعجابات</span>
            </div>
            <span className="nataj-metric-sep" aria-hidden="true" />
            <div className="nataj-metric-cell">
              <strong>—</strong>
              <span>المتابعون</span>
            </div>
            <span className="nataj-metric-sep" aria-hidden="true" />
            <div className="nataj-metric-cell">
              <strong>—</strong>
              <span>يتابع</span>
            </div>
          </div>

          {noticeMessage ? (
            <div className="form-banner-success" role="status">
              {noticeMessage}
            </div>
          ) : null}

          {isStoreMember ? (
            <div
              className="nataj-store-action-bar"
              aria-label="أدوات إدارة المتجر"
            >
              {canManageProducts ? (
                <button
                  type="button"
                  className="nataj-olive-pill"
                  onClick={() =>
                    setNoticeMessage(
                      'ستتوفر ميزة رفع وإدارة المنتجات في الإصدار v0.3.',
                    )
                  }
                >
                  <PlusBoxIcon size={20} />
                  <span>رفع منتج</span>
                </button>
              ) : null}

              {canManageOrders ? (
                <button
                  type="button"
                  className="nataj-sage-pill"
                  onClick={() =>
                    setNoticeMessage(
                      'ستتوفر متابعة الطلبات وإدارتها في الإصدار v0.5.',
                    )
                  }
                >
                  <ClipboardOrdersIcon size={20} />
                  <span>الطلبات</span>
                </button>
              ) : null}

              {canReplyChats ? (
                <button
                  type="button"
                  className="nataj-sage-pill"
                  onClick={() =>
                    setNoticeMessage(
                      'ستتوفر المحادثات المباشرة مع العملاء في الإصدار v0.5.',
                    )
                  }
                >
                  <ChatIcon size={20} />
                  <span>المحادثات</span>
                </button>
              ) : null}

              <Link to={`/store/${store.id}`} className="nataj-sage-pill">
                <SettingsIcon size={20} />
                <span>إعدادات المتجر</span>
              </Link>
            </div>
          ) : (
            <div className="nataj-store-action-bar">
              <button
                type="button"
                className="nataj-sage-pill nataj-action-wide"
                onClick={() =>
                  setNoticeMessage('ستتوفر ميزة متابعة المتاجر في الإصدار v0.4.')
                }
              >
                <FollowPersonIcon size={20} />
                <span>متابعة</span>
              </button>

              <button
                type="button"
                className="nataj-sage-pill nataj-action-wide"
                onClick={() =>
                  setNoticeMessage(
                    'ستتوفر المحادثة المباشرة مع التاجر في الإصدار v0.5.',
                  )
                }
              >
                <ChatIcon size={20} />
                <span>محادثة</span>
              </button>
            </div>
          )}
        </section>

        <nav aria-label="أقسام المتجر" className="nataj-store-tabs-nav">
          <div
            className={`nataj-store-tabs-grid ${isStoreMember ? 'cols-3' : 'cols-2'}`}
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'products'}
              className={`nataj-store-tab${activeTab === 'products' ? ' active' : ''}`}
              onClick={() => setActiveTab('products')}
            >
              المنتجات
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'offers'}
              className={`nataj-store-tab${activeTab === 'offers' ? ' active' : ''}`}
              onClick={() => setActiveTab('offers')}
            >
              العروض
            </button>

            {isStoreMember ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'recommendations'}
                className={`nataj-store-tab${activeTab === 'recommendations' ? ' active' : ''}`}
                onClick={() => setActiveTab('recommendations')}
              >
                توصيات المتجر
              </button>
            ) : null}
          </div>
        </nav>

        {activeTab === 'products' ? (
          <EmptyState
            title="قسم المنتجات قريبًا"
            description="ستظهر منتجات المتجر هنا بعد إطلاق كتالوج المنتجات في الإصدار v0.3."
          />
        ) : activeTab === 'offers' ? (
          <EmptyState
            title="قسم العروض قريبًا"
            description="ستظهر عروض المتجر الخاصة هنا بعد إطلاق نظام العروض في الإصدار v0.4."
          />
        ) : (
          <EmptyState
            title="توصيات المتجر قريبًا"
            description="ستظهر التوصيات التحليلية لتحسين أداء متجرك في الإصدار v0.4."
          />
        )}
      </div>
    </div>
  );
}
