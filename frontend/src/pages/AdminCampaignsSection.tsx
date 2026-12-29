import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { AdminDateFilterPopover } from '../components/AdminDateFilterPopover';
import { matchesDateRangeFilter } from '../utils/dateFilters';
import {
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
  const [reactivateTarget, setReactivateTarget] =
    useState<SeasonalCampaign | null>(null);
  const [confirmCampaignAction, setConfirmCampaignAction] = useState<{
    campaign: SeasonalCampaign;
    nextStatus: 'draft' | 'cancelled';
    title: string;
    description: string;
    confirmLabel: string;
  } | null>(null);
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
          ? 'تم تفعيل حملة المناسبات والمواسم بنجاح.'
          : vars.nextStatus === 'cancelled'
            ? 'تم حذف حملة المناسبات والمواسم بنجاح.'
            : 'تم إيقاف حملة المناسبات والمواسم مؤقتًا.',
      );
    },
    onError: (err) => {
      const msg = extractSubmissionError(
        err,
        'تعذر تحديث حالة حملة المناسبات والمواسم.',
      ).message;
      if (reactivateTarget) {
        setModalError(msg);
      } else {
        onBanner(msg);
      }
    },
  });

  function handleActivateClick(campaign: SeasonalCampaign) {
    if (campaign.status === 'active') {
      setConfirmCampaignAction({
        campaign,
        nextStatus: 'draft',
        title: 'تأكيد إيقاف حملة المناسبات والمواسم',
        description: `هل تريد إيقاف حملة «${campaign.name}» مؤقتًا وإخفاءها عن الصفحة الرئيسية؟`,
        confirmLabel: 'إيقاف الحملة',
      });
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
    setConfirmCampaignAction({
      campaign,
      nextStatus: 'cancelled',
      title: 'تأكيد حذف حملة المناسبات والمواسم',
      description: `هل أنت متأكد من حذف حملة «${campaign.name}»؟ لا يمكن التراجع عن هذا الإجراء.`,
      confirmLabel: 'حذف الحملة',
    });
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

  const allCampaigns = campaignsQuery.data?.results ?? [];

  const filteredCampaigns = allCampaigns.filter((camp) => {
    const expired = isCampaignExpired(camp);
    const derivedStatus =
      camp.status === 'active'
        ? 'active'
        : camp.status === 'scheduled'
          ? 'scheduled'
          : camp.status === 'ended' || expired
            ? 'ended'
            : 'paused';

    if (statusFilter !== 'all' && derivedStatus !== statusFilter) return false;
    if (!matchesDateRangeFilter(camp.starts_at, fromDate, toDate)) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return `${camp.name} ${camp.description ?? ''}`.toLowerCase().includes(q);
  });

  return (
    <>
      <div className="nataj-campaigns-toolbar">
        <Link to="/admin/campaigns/new" className="nataj-primary-pill-btn">
          <span className="nataj-big-plus-inline" aria-hidden="true">+</span>
          <span>إضافة حملة مناسبات ومواسم</span>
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

        <AdminDateFilterPopover
          fromDate={fromDate}
          toDate={toDate}
          variant="beige"
          dialogLabel="تصفية الحملات بالتاريخ"
          onChange={(nextFrom, nextTo) => {
            setFromDate(nextFrom);
            setToDate(nextTo);
          }}
        />
      </div>

      <section className="nataj-table-card" aria-label="جدول حملات المناسبات الخاصة والمواسم">
        {campaignsQuery.isPending ? (
          <LoadingState label="جاري تحميل حملات المناسبات الخاصة والمواسم..." />
        ) : campaignsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل حملات المناسبات الخاصة والمواسم من الخادم."
            onRetry={() => void campaignsQuery.refetch()}
          />
        ) : filteredCampaigns.length === 0 ? (
          <EmptyState
            title="لا توجد حملات موسمية مطابقة"
            description="أنشئ حملة مناسبات ومواسم جديدة بهويتها وألوانها الخاصة."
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
                  const expired = isCampaignExpired(campaign);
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
                            to={`/admin/campaigns/${campaign.id}/edit`}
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
      <ActionConfirmModal
        isOpen={Boolean(confirmCampaignAction)}
        title={confirmCampaignAction?.title ?? ''}
        description={confirmCampaignAction?.description ?? ''}
        danger
        confirmLabel={confirmCampaignAction?.confirmLabel ?? 'تأكيد'}
        cancelLabel="تراجع"
        isPending={toggleMutation.isPending}
        onConfirm={() => {
          if (confirmCampaignAction) {
            const target = confirmCampaignAction;
            setConfirmCampaignAction(null);
            toggleMutation.mutate({
              id: target.campaign.id,
              nextStatus: target.nextStatus,
            });
          }
        }}
        onClose={() => setConfirmCampaignAction(null)}
      />
    </>
  );
}
