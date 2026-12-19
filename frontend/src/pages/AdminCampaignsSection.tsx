import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AddCircleIcon,
  CloseIcon,
  MegaphoneIcon,
  PencilIcon,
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

export function AdminCampaignsSection({
  onBanner,
}: {
  onBanner: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>(
    'all',
  );
  const [reactivateTarget, setReactivateTarget] =
    useState<SeasonalCampaign | null>(null);
  const [newEndDate, setNewEndDate] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ['admin', 'campaigns'],
    queryFn: () => listAdminCampaigns(),
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: {
      id: number;
      nextStatus: 'active' | 'draft';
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
    const isCampActive = camp.status === 'active';
    if (statusFilter === 'active' && !isCampActive) return false;
    if (statusFilter === 'paused' && isCampActive) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return `${camp.name} ${camp.description ?? ''}`.toLowerCase().includes(q);
  });

  return (
    <>
      <div className="nataj-admin-white-filters">
        <Link to="/admin/campaigns/new" className="nataj-primary-pill-btn">
          <AddCircleIcon size={20} />
          <span>+ حملة موسمية جديدة</span>
        </Link>

        <div className="nataj-white-select-wrap">
          <select
            aria-label="حالة الحملة"
            className="nataj-white-select-pill"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value as 'all' | 'active' | 'paused',
              )
            }
          >
            <option value="all">جميع الحملات</option>
            <option value="active">نشطة</option>
            <option value="paused">متوقفة</option>
          </select>
        </div>

        <div className="nataj-white-search-pill">
          <input
            type="search"
            placeholder="ابحث باسم الحملة الموسمية..."
            aria-label="ابحث في الحملات"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
          <SearchIcon size={18} />
        </div>
      </div>

      <section className="nataj-table-card" aria-label="جدول الحملات الموسمية">
        {campaignsQuery.isPending ? (
          <LoadingState label="جاري تحميل الحملات الموسمية..." />
        ) : campaignsQuery.isError ? (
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
                  <th scope="col">الحملة</th>
                  <th scope="col">الفترة</th>
                  <th scope="col" className="text-center">الحالة</th>
                  <th scope="col" className="text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredCampaigns.map((campaign) => {
                  const expired = isCampaignExpired(campaign);
                  const isActiveCamp = campaign.status === 'active';
                  return (
                    <tr key={campaign.id}>
                      <td>
                        <div className="nataj-emp-name-cell">
                          <strong>{campaign.name}</strong>
                          <span>
                            {campaign.description || `حملة #${campaign.id}`}
                          </span>
                        </div>
                      </td>
                      <td className="tabular-nums">
                        {campaign.starts_at.slice(0, 10)} —{' '}
                        {campaign.ends_at.slice(0, 10)}
                      </td>
                      <td className="text-center">
                        <span
                          className={`status-badge ${
                            isActiveCamp
                              ? 'approved'
                              : expired
                                ? 'rejected'
                                : 'pending'
                          }`}
                        >
                          {isActiveCamp
                            ? 'نشطة'
                            : expired
                              ? 'منتهية'
                              : 'متوقفة'}
                        </span>
                      </td>
                      <td className="text-center">
                        <div className="nataj-user-row-actions">
                          <Link
                            to={`/admin/campaigns/${campaign.id}/edit`}
                            className="btn-secondary"
                          >
                            <PencilIcon size={15} />
                            <span>تعديل</span>
                          </Link>

                          <button
                            type="button"
                            disabled={toggleMutation.isPending}
                            className="btn-primary"
                            onClick={() => handleActivateClick(campaign)}
                          >
                            {isActiveCamp ? 'إيقاف مؤقت' : 'تفعيل'}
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
