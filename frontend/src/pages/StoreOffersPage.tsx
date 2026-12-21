import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  BlockUserIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  DiscoverGridIcon,
  DocumentIcon,
  PencilIcon,
  SearchIcon,
  TrashIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { formatCurrencyArabic } from '../services/catalogService';
import { cancelOffer, listMyOffers } from '../services/promotionsService';
import type { Offer, OfferStatus } from '../types/promotions';
import { extractSubmissionError } from '../utils/formErrors';
import './catalogPages.css';
import './promotionsPages.css';

const STATUS_LABELS: Record<OfferStatus, string> = {
  active: 'مفعلة',
  draft: 'مسودة',
  expired: 'منتهية',
  cancelled: 'ملغاة',
};

const STATUS_TABS: Array<{ value: OfferStatus | 'all'; label: string }> = [
  { value: 'all', label: 'الكل' },
  { value: 'draft', label: 'مسودة' },
  { value: 'expired', label: 'منتهية' },
  { value: 'active', label: 'مفعلة' },
];

function renderTabIcon(value: OfferStatus | 'all') {
  switch (value) {
    case 'all':
      return <DiscoverGridIcon size={16} />;
    case 'draft':
      return <DocumentIcon size={16} />;
    case 'expired':
      return <BlockUserIcon size={16} />;
    case 'active':
      return <CheckIcon size={16} />;
  }
}

export function StoreOffersPage() {
  const { storeId } = useParams();
  const activeStoreId = Number(storeId);
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<OfferStatus | 'all'>('all');
  const [searchText, setSearchText] = useState('');
  const [offerToCancel, setOfferToCancel] = useState<Offer | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const offersQuery = useQuery({
    queryKey: ['promotions', 'my-offers', activeStoreId],
    queryFn: () => listMyOffers({ store_id: activeStoreId }),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0,
  });

  const cancelMutation = useMutation({
    mutationFn: (offerId: number) => cancelOffer(offerId),
    onSuccess: () => {
      setOfferToCancel(null);
      setCancelError(null);
      void queryClient.invalidateQueries({ queryKey: ['promotions', 'my-offers'] });
    },
    onError: (err) => {
      setCancelError(
        extractSubmissionError(err, 'تعذر إلغاء العرض حاليًا.').message,
      );
    },
  });

  const allOffers = offersQuery.data?.results ?? [];
  const filteredOffers = allOffers.filter((offer) => {
    const matchesStatus =
      statusFilter === 'all' ? true : offer.status === statusFilter;
    const term = searchText.trim().toLowerCase();
    const matchesSearch = !term
      ? true
      : (offer.title ?? '').toLowerCase().includes(term) ||
        (offer.product_name ?? '').toLowerCase().includes(term) ||
        (offer.description ?? '').toLowerCase().includes(term);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <div className="nataj-subpage-container">
        <div className="nataj-store-products-top-row">
          <div className="nataj-pill-search-bar nataj-store-search-compact">
            <span className="nataj-search-submit-circle" aria-hidden="true">
              <SearchIcon size={20} />
            </span>
            <input
              type="search"
              aria-label="ابحث عن عرض"
              placeholder="ابحث عن عرض..."
              className="nataj-pill-search-input"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>

          <Link
            to={`/store/${activeStoreId}/offers/new`}
            className="nataj-store-add-cta-btn"
          >
            <span className="nataj-big-plus-mark" aria-hidden="true">+</span>
            <span>عرض جديد</span>
          </Link>

          <BackButton fallbackTo={`/store/${activeStoreId}`} />
        </div>

        <div className="nataj-offers-tabs-center-wrap">
          <div
            role="tablist"
            aria-label="تصفية العروض حسب الحالة"
            className="nataj-store-status-tabs nataj-offers-tabs-pillbox"
          >
            {STATUS_TABS.map((tab) => {
              const isSelected = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`nataj-offers-tab-item${isSelected ? ' is-active' : ''}`}
                  onClick={() => setStatusFilter(tab.value)}
                >
                  {renderTabIcon(tab.value)}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {offersQuery.isPending ? (
          <LoadingState label="جاري تحميل عروض المتجر..." />
        ) : offersQuery.isError ? (
          <ErrorState
            message="تعذر تحميل عروض المتجر."
            onRetry={() => void offersQuery.refetch()}
          />
        ) : filteredOffers.length === 0 ? (
          <div className="nataj-empty-wrap">
            <EmptyState
              title="لا توجد عروض مطابقة"
              description="أضف عرضًا جديدًا لأحد منتجات متجرك لزيادة الظهور والمبيعات."
            />
            <div className="nataj-empty-action-row">
              <Link
                to={`/store/${activeStoreId}/offers/new`}
                className="nataj-store-add-cta-btn"
              >
                <span className="nataj-big-plus-mark" aria-hidden="true">+</span>
                <span>إضافة عرض جديد</span>
              </Link>
            </div>
          </div>
        ) : (
          <section aria-label="قائمة عروض المتجر" className="nataj-product-grid-3">
            {filteredOffers.map((offer) => {
              const currencyLabel = formatCurrencyArabic(offer.currency ?? 'YER');
              const isCancelledOrExpired =
                offer.status === 'cancelled' || offer.status === 'expired';
              const startText = new Date(offer.starts_at).toLocaleDateString('en-GB');
              const endText = new Date(offer.ends_at).toLocaleDateString('en-GB');

              return (
                <article key={offer.id} className="nataj-merchant-offer-card">
                  <div className="nataj-merchant-offer-media">
                    <img
                      src={offer.product_image || '/images/hero-banner.jpg'}
                      alt={offer.title || offer.product_name || 'منتج العرض'}
                    />
                    <span
                      className={`nataj-offer-status-pill is-${offer.status}`}
                    >
                      {offer.status === 'active' ? (
                        <CheckCircleIcon size={14} />
                      ) : offer.status === 'draft' ? (
                        <DocumentIcon size={13} />
                      ) : offer.status === 'expired' ? (
                        <BlockUserIcon size={13} />
                      ) : null}
                      <span>{STATUS_LABELS[offer.status]}</span>
                    </span>
                  </div>

                  <div className="nataj-merchant-offer-body">
                    <h2>{offer.title || offer.product_name || `عرض #${offer.id}`}</h2>

                    <div className="nataj-merchant-offer-price-stack">
                      <span className="nataj-price-old">{offer.original_price}</span>
                      <span className="nataj-price-discount">
                        {offer.discount_price}
                      </span>
                      <span className="nataj-price-currency-text">
                        {currencyLabel}
                      </span>
                    </div>

                    <div className="nataj-merchant-offer-dates">
                      <CalendarIcon size={15} />
                      <span>
                        من {startText} إلى {endText}
                      </span>
                    </div>

                    <div className="nataj-merchant-offer-actions">
                      <Link
                        to={`/store/${activeStoreId}/offers/${offer.id}/edit`}
                        className="nataj-offer-edit-pill"
                      >
                        <PencilIcon size={15} />
                        <span>تعديل</span>
                      </Link>
                      <button
                        type="button"
                        disabled={isCancelledOrExpired}
                        className="nataj-offer-cancel-pill"
                        onClick={() => {
                          setCancelError(null);
                          setOfferToCancel(offer);
                        }}
                      >
                        <TrashIcon size={15} />
                        <span>إلغاء</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>

      <ActionConfirmModal
        isOpen={Boolean(offerToCancel)}
        title="إلغاء العرض الخاص"
        description={`هل أنت متأكد من إلغاء العرض على منتج «${offerToCancel?.product_name ?? offerToCancel?.title ?? ''}»؟ لن يظهر للعملاء بعد الآن.`}
        danger
        confirmLabel="تأكيد الإلغاء"
        cancelLabel="تراجع"
        isPending={cancelMutation.isPending}
        errorMessage={cancelError}
        onConfirm={() => {
          if (offerToCancel) {
            cancelMutation.mutate(offerToCancel.id);
          }
        }}
        onClose={() => {
          setOfferToCancel(null);
          setCancelError(null);
        }}
      />
    </div>
  );
}
