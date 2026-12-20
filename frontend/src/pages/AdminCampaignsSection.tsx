import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../api/apiClient';
import {
  CalendarIcon,
  CloseIcon,
  MegaphoneIcon,
  SearchIcon,
} from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  listAdminCampaigns,
  updateCampaign,
} from '../services/promotionsService';
import type { SeasonalCampaign } from '../types/promotions';
import { extractSubmissionError } from '../utils/formErrors';
import './storeManagement.css';
import './promotionsPages.css';

const PREVIEW_CAMPAIGNS: SeasonalCampaign[] = [
  {
    id: 9001,
    name: 'حملة رمضان المبارك',
    description: 'حملة رمضان المبارك',
    home_banner_image: null,
    page_banner_image: null,
    primary_color: '#2E5339',
    secondary_color: '#6C7362',
    card_color: '#C99E58',
    text_color: '#F4ECE1',
    starts_at: '2025-02-25T00:00:00Z',
    ends_at: '2025-03-25T23:59:59Z',
    status: 'active',
    created_by_id: 1,
    created_at: '2025-02-01T00:00:00Z',
    updated_at: '2025-02-01T00:00:00Z',
  },
  {
    id: 9002,
    name: 'حملة عيد الفطر المبارك',
    description: 'حملة عيد الفطر المبارك',
    home_banner_image: null,
    page_banner_image: null,
    primary_color: '#4E7D73',
    secondary_color: '#C97B63',
    card_color: '#E6C280',
    text_color: '#F7F1E5',
    starts_at: '2025-03-28T00:00:00Z',
    ends_at: '2025-04-05T23:59:59Z',
    status: 'scheduled',
    created_by_id: 1,
    created_at: '2025-02-10T00:00:00Z',
    updated_at: '2025-02-10T00:00:00Z',
  },
  {
    id: 9003,
    name: 'حملة العودة للمدارس',
    description: 'حملة العودة للمدارس',
    home_banner_image: null,
    page_banner_image: null,
    primary_color: '#1F3A52',
    secondary_color: '#D49A37',
    card_color: '#6E8F64',
    text_color: '#FAF5EE',
    starts_at: '2024-09-01T00:00:00Z',
    ends_at: '2024-09-15T23:59:59Z',
    status: 'ended',
    created_by_id: 1,
    created_at: '2024-08-15T00:00:00Z',
    updated_at: '2024-08-15T00:00:00Z',
  },
  {
    id: 9004,
    name: 'حملة الشتاء والمنتجات الدافئة',
    description: 'حملة الشتاء والمنتجات الدافئة',
    home_banner_image: null,
    page_banner_image: null,
    primary_color: '#2B4C65',
    secondary_color: '#A94F35',
    card_color: '#6B7F4A',
    text_color: '#F5EFE6',
    starts_at: '2024-11-20T00:00:00Z',
    ends_at: '2024-12-15T23:59:59Z',
    status: 'ended',
    created_by_id: 1,
    created_at: '2024-11-01T00:00:00Z',
    updated_at: '2024-11-01T00:00:00Z',
  },
  {
    id: 9005,
    name: 'حملة عيد الأضحى المبارك',
    description: 'حملة عيد الأضحى المبارك',
    home_banner_image: null,
    page_banner_image: null,
    primary_color: '#2E5339',
    secondary_color: '#C9A76A',
    card_color: '#DFD2B8',
    text_color: '#FAF5EE',
    starts_at: '2024-06-15T00:00:00Z',
    ends_at: '2024-06-23T23:59:59Z',
    status: 'ended',
    created_by_id: 1,
    created_at: '2024-06-01T00:00:00Z',
    updated_at: '2024-06-01T00:00:00Z',
  },
];

function isCampaignExpired(campaign: SeasonalCampaign): boolean {
  const endMs = Date.parse(campaign.ends_at);
  return !Number.isNaN(endMs) && endMs < Date.now();
}

function formatSlash(iso: string): string {
  return iso.slice(0, 10).replace(/-/g, '/');
}

export function AdminCampaignsSection({
  onBanner,
}: {
  onBanner: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'scheduled' | 'ended' | 'paused'
  >('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateOpen, setDateOpen] = useState(false);
  const [reactivateTarget, setReactivateTarget] =
    useState<SeasonalCampaign | null>(null);
  const [newEndDate, setNewEndDate] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ['admin', 'campaigns'],
    queryFn: () => listAdminCampaigns(),
    retry: false,
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: {
      id: number;
      nextStatus: 'active' | 'draft' | 'cancelled';
      ends_at?: string;
    }) =>
      updateCampaign(vars.id, {
        status: vars.nextStatus,
        ...(vars.ends_at ? { ends_at: vars.ends_at } : {}),
      }),
    onSuccess: async (_res, vars) => {
      setReactivateTarget(null);
      setNewEndDate('');
      setModalError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] });
      await queryClient.invalidateQueries({
        queryKey: ['promotions', 'active-campaign'],
      });
      onBanner(
        vars.nextStatus === 'active'
          ? 'تم تفعيل الحملة الموسمية بنجاح.'
          : vars.nextStatus === 'cancelled'
            ? 'تم حذف الحملة الموسمية بنجاح.'
            : 'تم إيقاف الحملة الموسمية مؤقتًا.',
      );
    },
    onError: (err) => {
      const msg = extractSubmissionError(
        err,
        'تعذر تحديث حالة الحملة الموسمية.',
      ).message;
      if (reactivateTarget) {
        setModalError(msg);
      } else {
        onBanner(msg);
      }
    },
  });

  function handleActivateClick(campaign: SeasonalCampaign) {
    if (isPreview404) {
      onBanner('هذا عرض معاينة للجدول؛ يتفعّل التعديل عند ربط مسار /api/v1/admin/campaigns في الخادم.');
      return;
    }

    if (campaign.status === 'active') {
      toggleMutation.mutate({ id: campaign.id, nextStatus: 'draft' });
      return;
    }

    if (isCampaignExpired(campaign)) {
      setNewEndDate('');
      setModalError(null);
      setReactivateTarget(campaign);
      return;
    }

    toggleMutation.mutate({ id: campaign.id, nextStatus: 'active' });
  }

  function handleDeleteClick(campaign: SeasonalCampaign) {
    if (isPreview404) {
      onBanner('هذا عرض معاينة للجدول؛ يتفعّل الحذف عند ربط مسار /api/v1/admin/campaigns في الخادم.');
      return;
    }
    toggleMutation.mutate({ id: campaign.id, nextStatus: 'cancelled' });
  }

  function handleReactivateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reactivateTarget) return;

    if (!newEndDate) {
      setModalError('يجب تحديد تاريخ انتهاء جديد لإعادة تفعيل الحملة المنتهية.');
      return;
    }

    const endMs = Date.parse(`${newEndDate}T23:59:59Z`);
    if (Number.isNaN(endMs) || endMs <= Date.now()) {
      setModalError('تاريخ الانتهاء الجديد يجب أن يكون في المستقبل.');
      return;
    }

    toggleMutation.mutate({
      id: reactivateTarget.id,
      nextStatus: 'active',
      ends_at: `${newEndDate}T23:59:59Z`,
    });
  }

  const isPreview404 =
    campaignsQuery.isError &&
    campaignsQuery.error instanceof ApiClientError &&
    campaignsQuery.error.status === 404;

  const allCampaigns = isPreview404
    ? PREVIEW_CAMPAIGNS
    : (campaignsQuery.data?.results ?? []);

  const filteredCampaigns = allCampaigns.filter((camp) => {
    const expired = !isPreview404 && isCampaignExpired(camp);
    const derivedStatus =
      camp.status === 'active'
        ? 'active'
        : camp.status === 'scheduled'
          ? 'scheduled'
          : camp.status === 'ended' || expired
            ? 'ended'
            : 'paused';

    if (statusFilter !== 'all' && derivedStatus !== statusFilter) return false;
    const startDate = camp.starts_at.slice(0, 10);
    if (fromDate && startDate < fromDate) return false;
    if (toDate && startDate > toDate) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return `${camp.name} ${camp.description ?? ''}`.toLowerCase().includes(q);
  });

  return (
    <>
      <div className="nataj-campaigns-toolbar">
        <Link to="/admin/campaigns/new" className="nataj-primary-pill-btn">
          <span className="nataj-big-plus-inline" aria-hidden="true">+</span>
          <span>إضافة حملة موسمية</span>
        </Link>

        <div className="nataj-beige-search-pill">
          <SearchIcon size={18} />
          <input
            type="search"
            placeholder="ابحث باسم الحملة..."
            aria-label="ابحث في الحملات"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        <div className="nataj-beige-select-wrap">
          <select
            aria-label="حالة الحملة"
            className="nataj-beige-select-pill"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value as
                  | 'all'
                  | 'active'
                  | 'scheduled'
                  | 'ended'
                  | 'paused',
              )
            }
          >
            <option value="all">جميع الحالات</option>
            <option value="active">نشطة</option>
            <option value="scheduled">مجدولة</option>
            <option value="ended">منتهية</option>
            <option value="paused">متوقفة</option>
          </select>
        </div>

        <div className="nataj-date-popover-wrap">
          <button
            type="button"
            aria-expanded={dateOpen}
            className={`nataj-beige-date-btn${fromDate || toDate ? ' is-active' : ''}`}
            onClick={() => setDateOpen((prev) => !prev)}
          >
            <CalendarIcon size={17} />
            <span>من - إلى</span>
          </button>

          {dateOpen ? (
            <div className="nataj-date-range-popover" role="dialog" aria-label="تصفية الحملات بالتاريخ">
              <label className="nataj-field-mini">
                <span>من تاريخ</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </label>
              <label className="nataj-field-mini">
                <span>إلى تاريخ</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </label>
              <div className="nataj-date-popover-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setDateOpen(false);
                  }}
                >
                  مسح
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setDateOpen(false)}
                >
                  تطبيق
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {isPreview404 ? (
        <div role="status" className="nataj-alert-banner-warning">
          بيانات معاينة تصميمية للجدول لحين تفعيل مسار <code>/api/v1/admin/campaigns</code> في الخادم.
        </div>
      ) : null}

      <section className="nataj-table-card" aria-label="جدول الحملات الموسمية">
        {campaignsQuery.isPending ? (
          <LoadingState label="جاري تحميل الحملات الموسمية..." />
        ) : campaignsQuery.isError && !isPreview404 ? (
          <ErrorState
            message="تعذر تحميل الحملات الموسمية."
            onRetry={() => void campaignsQuery.refetch()}
          />
        ) : filteredCampaigns.length === 0 ? (
          <EmptyState
            title="لا توجد حملات موسمية مطابقة"
            description="أنشئ حملة موسمية جديدة بهويتها وألوانها الخاصة."
          />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th scope="col">اسم الحملة</th>
                  <th scope="col" className="text-center">الفترة الزمنية</th>
                  <th scope="col" className="text-center">ألوان الواجهة</th>
                  <th scope="col" className="text-center">الحالة</th>
                  <th scope="col" className="text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredCampaigns.map((campaign) => {
                  const expired = !isPreview404 && isCampaignExpired(campaign);
                  const isActiveCamp = campaign.status === 'active';
                  const isScheduledCamp = campaign.status === 'scheduled';
                  const isEndedCamp = campaign.status === 'ended' || expired;

                  return (
                    <tr key={campaign.id}>
                      <td>
                        <strong>{campaign.name}</strong>
                      </td>
                      <td className="tabular-nums text-center">
                        {formatSlash(campaign.starts_at)} -{' '}
                        {formatSlash(campaign.ends_at)}
                      </td>
                      <td className="text-center">
                        <div
                          className="nataj-campaign-swatches"
                          aria-label="ألوان الواجهة"
                        >
                          <span
                            className="nataj-swatch-dot"
                            style={{ backgroundColor: campaign.primary_color }}
                            title={campaign.primary_color}
                          />
                          <span
                            className="nataj-swatch-dot"
                            style={{ backgroundColor: campaign.secondary_color }}
                            title={campaign.secondary_color}
                          />
                          <span
                            className="nataj-swatch-dot"
                            style={{ backgroundColor: campaign.card_color }}
                            title={campaign.card_color}
                          />
                          <span
                            className="nataj-swatch-dot"
                            style={{ backgroundColor: campaign.text_color }}
                            title={campaign.text_color}
                          />
                        </div>
                      </td>
                      <td className="text-center">
                        <span
                          className={`nataj-camp-status-pill ${
                            isActiveCamp
                              ? 'is-active'
                              : isScheduledCamp
                                ? 'is-scheduled'
                                : isEndedCamp
                                  ? 'is-ended'
                                  : 'is-paused'
                          }`}
                        >
                          {isActiveCamp
                            ? 'نشطة'
                            : isScheduledCamp
                              ? 'مجدولة'
                              : isEndedCamp
                                ? 'منتهية'
                                : 'متوقفة'}
                        </span>
                      </td>
                      <td className="text-center">
                        <div className="nataj-camp-actions-row">
                          <button
                            type="button"
                            disabled={toggleMutation.isPending}
                            aria-label={isActiveCamp ? 'إيقاف' : 'تفعيل'}
                            className={
                              isActiveCamp
                                ? 'nataj-camp-stop-btn'
                                : 'nataj-camp-activate-btn'
                            }
                            onClick={() => handleActivateClick(campaign)}
                          >
                            {isActiveCamp ? 'إيقاف' : 'تنشيط'}
                          </button>

                          <Link
                            to={
                              isPreview404
                                ? '/admin/campaigns/new'
                                : `/admin/campaigns/${campaign.id}/edit`
                            }
                            className="nataj-camp-edit-btn"
                          >
                            تعديل
                          </Link>

                          <button
                            type="button"
                            disabled={toggleMutation.isPending}
                            className="nataj-camp-delete-btn"
                            onClick={() => handleDeleteClick(campaign)}
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {reactivateTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reactivate-campaign-title"
          className="nataj-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setReactivateTarget(null);
            }
          }}
        >
          <div className="nataj-modal-card">
            <div className="nataj-modal-head">
              <div className="nataj-modal-title-group">
                <MegaphoneIcon size={22} />
                <h2 id="reactivate-campaign-title">
                  تحديد تاريخ انتهاء جديد للحملة
                </h2>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                className="nataj-modal-close-icon-btn"
                onClick={() => setReactivateTarget(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <p className="nataj-confirm-dialog-desc">
              الحملة «{reactivateTarget.name}» منتهية الصلاحية حاليًا. حدد تاريخ انتهاء جديد لإعادة تفعيلها.
            </p>

            <form className="form-stack" onSubmit={handleReactivateSubmit}>
              <div className="form-field">
                <label htmlFor="campaign-new-end-date">تاريخ الانتهاء الجديد *</label>
                <input
                  id="campaign-new-end-date"
                  type="date"
                  className="nataj-pill-input"
                  value={newEndDate}
                  onChange={(event) => setNewEndDate(event.target.value)}
                />
              </div>

              {modalError ? (
                <div role="alert" className="form-banner-error">
                  {modalError}
                </div>
              ) : null}

              <div className="nataj-confirm-dialog-actions">
                <button
                  type="button"
                  className="nataj-confirm-btn-cancel"
                  onClick={() => setReactivateTarget(null)}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="nataj-confirm-btn-primary"
                  disabled={toggleMutation.isPending}
                >
                  {toggleMutation.isPending
                    ? 'جاري التفعيل...'
                    : 'حفظ وتفعيل الحملة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
