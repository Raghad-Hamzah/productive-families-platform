import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { MailIcon, StoreIcon, TagIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import './storeManagement.css';
import {
  listEmployeeInvitations,
  respondToEmployeeInvitation,
  type StoreEmployeeItem,
} from '../services/storeManagementService';
import type {
  StoreEmployeePermission,
  StoreEmployeeStatus,
} from '../types/stores';
import { extractSubmissionError } from '../utils/formErrors';

const INVITATION_STATUS_LABELS: Record<StoreEmployeeStatus, string> = {
  pending: 'دعوة معلقة',
  active: 'تم القبول (نشط)',
  suspended: 'موقوف',
  ended: 'منتهي العمل',
  rejected: 'مرفوضة',
};

const PERMISSION_LABELS: Record<StoreEmployeePermission, string> = {
  manage_products: 'إدارة المنتجات',
  manage_orders: 'إدارة الطلبات',
  reply_to_conversations: 'الرد على المحادثات',
  view_notifications: 'عرض الإشعارات',
  view_analytics: 'عرض التحليلات',
  manage_campaign_products: 'إدارة منتجات الحملات',
};

export function EmployeeInvitationsPage() {
  const { refreshSession } = useAuth();
  const queryClient = useQueryClient();

  const [actionSuccess, setActionSuccess] = useState<{
    message: string;
    acceptedStoreId?: number;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const invitationsQuery = useQuery({
    queryKey: ['employee-invitations'],
    queryFn: listEmployeeInvitations,
  });

  const respondMutation = useMutation({
    mutationFn: ({
      employeeId,
      action,
    }: {
      employeeId: number;
      action: 'accept' | 'reject';
    }) => respondToEmployeeInvitation(employeeId, action),
  });

  async function handleRespond(
    invitation: StoreEmployeeItem,
    action: 'accept' | 'reject',
  ) {
    setActionSuccess(null);
    setActionError(null);
    setBusyId(invitation.id);

    try {
      await respondMutation.mutateAsync({
        employeeId: invitation.id,
        action,
      });
      await queryClient.invalidateQueries({
        queryKey: ['employee-invitations'],
      });
      await refreshSession();

      if (action === 'accept') {
        setActionSuccess({
          message: `تم قبول دعوة العمل في ${invitation.store_name ?? `متجر #${invitation.store_id}`} بنجاح.`,
          acceptedStoreId: invitation.store_id,
        });
      } else {
        setActionSuccess({
          message: `تم رفض دعوة العمل في ${invitation.store_name ?? `متجر #${invitation.store_id}`}.`,
        });
      }
    } catch (error) {
      setActionError(
        extractSubmissionError(
          error,
          'تعذر تنفيذ الرد على الدعوة، يرجى المحاولة مرة أخرى.',
        ).message,
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="invitation-shell">
      <section className="invitation-card" style={{ textAlign: 'center' }}>
        <div className="invitation-icon-badge" aria-hidden="true">
          <MailIcon size={26} />
        </div>
        <div>
          <h1 style={{ margin: '0 0 0.35rem', color: 'var(--accent-primary-dark)' }}>
            دعوة عمل بالمتجر
          </h1>
          <p className="form-subtitle" style={{ margin: 0 }}>
            راجع تفاصيل الدعوات المرسلة إليك وقرّر القبول أو الرفض بكل وضوح.
          </p>
        </div>

        <div className="profile-actions-row" style={{ justifyContent: 'center' }}>
          <Link to="/profile" className="btn-secondary">
            العودة إلى حسابي
          </Link>
        </div>
      </section>

      {actionSuccess ? (
        <div className="form-banner-success" role="status">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{actionSuccess.message}</span>
            {actionSuccess.acceptedStoreId ? (
              <Link
                to={`/store/${actionSuccess.acceptedStoreId}`}
                className="btn-secondary"
              >
                فتح لوحة المتجر
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {actionError ? (
        <div className="form-banner-error" role="alert">
          {actionError}
        </div>
      ) : null}

      {invitationsQuery.isPending ? (
        <LoadingState label="جاري تحميل دعوات العمل..." />
      ) : invitationsQuery.isError ? (
        <ErrorState
          message="تعذر تحميل دعوات العمل."
          onRetry={() => void invitationsQuery.refetch()}
        />
      ) : (invitationsQuery.data?.length ?? 0) === 0 ? (
        <section className="dashboard-card">
          <EmptyState
            title="لا توجد دعوات عمل حاليًا"
            description="ستظهر هنا أي دعوة يرسلها لك صاحب متجر للعمل معه."
          />
        </section>
      ) : (
        invitationsQuery.data?.map((invitation) => {
          const isPendingInvitation = invitation.employment_status === 'pending';
          const isBusy = busyId === invitation.id;

          return (
            <article key={invitation.id} className="invitation-card">
              <div className="employee-row-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <StoreIcon size={18} />
                  <strong>
                    {invitation.store_name ?? `متجر #${invitation.store_id}`}
                  </strong>
                </div>
                <span className={`status-badge ${invitation.employment_status}`}>
                  {INVITATION_STATUS_LABELS[invitation.employment_status]}
                </span>
              </div>

              <div className="invitation-details-grid">
                <div className="invitation-detail-row">
                  <span className="invitation-detail-label">المتجر:</span>
                  <span>{invitation.store_name ?? `متجر #${invitation.store_id}`}</span>
                </div>

                {invitation.owner_name ? (
                  <div className="invitation-detail-row">
                    <span className="invitation-detail-label">مالك المتجر:</span>
                    <span>{invitation.owner_name}</span>
                  </div>
                ) : null}

                <div className="invitation-detail-row">
                  <span className="invitation-detail-label">الصلاحيات الممنوحة:</span>
                  <div className="filter-chips">
                    {invitation.permissions.map((perm) => (
                      <span key={perm} className="role-pill">
                        <TagIcon size={13} />
                        <span>{PERMISSION_LABELS[perm] ?? perm}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {isPendingInvitation ? (
                <div className="invitation-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={isBusy}
                    onClick={() => void handleRespond(invitation, 'accept')}
                  >
                    {isBusy ? 'جاري التنفيذ...' : 'قبول الدعوة'}
                  </button>
                  <button
                    type="button"
                    className="btn-danger-outline"
                    disabled={isBusy}
                    onClick={() => void handleRespond(invitation, 'reject')}
                  >
                    رفض الدعوة
                  </button>
                </div>
              ) : invitation.employment_status === 'active' ? (
                <Link
                  to={`/store/${invitation.store_id}`}
                  className="btn-secondary"
                >
                  الانتقال إلى لوحة المتجر
                </Link>
              ) : null}
            </article>
          );
        })
      )}
    </div>
  );
}