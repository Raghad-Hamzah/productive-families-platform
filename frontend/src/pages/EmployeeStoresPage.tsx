import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  CheckCircleIcon,
  CheckIcon,
  ChevronLeftIcon,
  ClockIcon,
  CloseIcon,
  EnvelopeInvitationIllustration,
  LogoutIcon,
  StoreIcon,
  TagIcon,
  UserIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  leaveStoreEmployment,
  listEmployeeInvitations,
  respondToEmployeeInvitation,
  type StoreEmployeeItem,
} from '../services/storeManagementService';
import { getMyStores } from '../services/storesService';
import type { StoreEmployeePermission } from '../types/stores';
import { extractSubmissionError } from '../utils/formErrors';
import {
  EMPLOYEE_PERMISSION_LABELS,
  EMPLOYEE_STATUS_LABELS,
} from './storeLabels';
import './storeManagement.css';

type WorkTab = 'current' | 'invitations' | 'previous';
type InvitationSubFilter = 'all' | 'pending' | 'active' | 'rejected';

export function EmployeeStoresPage() {
  const { user, refreshSession } = useAuth();
  const location = useLocation();
  const queryClient = useQueryClient();

  const initialTab: WorkTab = location.pathname.includes('/invitations')
    ? 'invitations'
    : 'current';

  const [activeTab, setActiveTab] = useState<WorkTab>(initialTab);
  const [inviteFilter, setInviteFilter] = useState<InvitationSubFilter>('all');
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acceptedStoreId, setAcceptedStoreId] = useState<number | null>(null);
  const [leaveStoreTarget, setLeaveStoreTarget] = useState<{
    storeId: number;
    storeName: string;
  } | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const myStoresQuery = useQuery({
    queryKey: ['stores', 'my'],
    queryFn: getMyStores,
    enabled: Boolean(user),
  });

  const invitationsQuery = useQuery({
    queryKey: ['employee-invitations'],
    queryFn: listEmployeeInvitations,
    enabled: Boolean(user),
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

  const leaveMutation = useMutation({
    mutationFn: (storeId: number) => leaveStoreEmployment(storeId),
    onSuccess: async () => {
      const leftName = leaveStoreTarget?.storeName ?? 'المتجر';
      setLeaveStoreTarget(null);
      setLeaveError(null);
      await queryClient.invalidateQueries({ queryKey: ['employee-invitations'] });
      await queryClient.invalidateQueries({ queryKey: ['stores', 'my'] });
      await refreshSession();
      setActionSuccess(`تم إنهاء عملك في «${leftName}» بنجاح.`);
    },
    onError: (err) => {
      setLeaveError(
        extractSubmissionError(err, 'تعذر الخروج من العمل حاليًا.').message,
      );
    },
  });

  async function handleRespond(
    invitation: StoreEmployeeItem,
    action: 'accept' | 'reject',
  ) {
    setActionError(null);
    setActionSuccess(null);

    try {
      await respondMutation.mutateAsync({ employeeId: invitation.id, action });
      await queryClient.invalidateQueries({ queryKey: ['employee-invitations'] });
      await queryClient.invalidateQueries({ queryKey: ['stores', 'my'] });
      await refreshSession();

      if (action === 'accept') {
        setAcceptedStoreId(invitation.store_id);
        setActionSuccess(
          `تم قبول دعوة العمل في ${invitation.store_name ?? `متجر #${invitation.store_id}`} بنجاح.`,
        );
      } else {
        setActionSuccess(
          `تم رفض دعوة العمل الخاصة بمتجر ${invitation.store_name ?? `#${invitation.store_id}`}.`,
        );
      }
    } catch (error) {
      setActionError(
        extractSubmissionError(error, 'تعذر معالجة الرد على الدعوة.').message,
      );
    }
  }

  const storesById = new Map((myStoresQuery.data ?? []).map((s) => [s.id, s]));
  const currentWorkplaces = user?.employeeStores ?? [];
  const allInvitations = invitationsQuery.data ?? [];

  const filteredInvitations = allInvitations.filter((inv) => {
    if (inviteFilter === 'all') return true;
    return inv.employment_status === inviteFilter;
  });

  const previousWorkplaces = allInvitations.filter(
    (inv) =>
      inv.employment_status === 'ended' || inv.employment_status === 'rejected',
  );

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container">
        <header className="nataj-emp-stores-header">
          <div className="nataj-dash-header-spacer" aria-hidden="true" />

          <nav aria-label="أقسام متاجر عملي" className="nataj-pill-tabs-nav">
            <button
              type="button"
              aria-selected={activeTab === 'current'}
              className={`nataj-pill-tab-btn${activeTab === 'current' ? ' active' : ''}`}
              onClick={() => setActiveTab('current')}
            >
              متاجر عملي
            </button>
            <button
              type="button"
              aria-selected={activeTab === 'invitations'}
              className={`nataj-pill-tab-btn${activeTab === 'invitations' ? ' active' : ''}`}
              onClick={() => setActiveTab('invitations')}
            >
              دعوات الانضمام
            </button>
            <button
              type="button"
              aria-selected={activeTab === 'previous'}
              className={`nataj-pill-tab-btn${activeTab === 'previous' ? ' active' : ''}`}
              onClick={() => setActiveTab('previous')}
            >
              متاجر عملي السابقة
            </button>
          </nav>

          <Link
            to="/profile"
            className="nataj-round-back-btn"
            aria-label="العودة"
            title="العودة"
          >
            <ChevronLeftIcon size={24} />
          </Link>
        </header>

        {actionSuccess ? (
          <div className="form-banner-success" role="status">
            <span>{actionSuccess}</span>
            {acceptedStoreId ? (
              <div style={{ marginTop: '0.6rem' }}>
                <Link to={`/store/${acceptedStoreId}`} className="btn-primary">
                  فتح لوحة المتجر
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        {actionError ? (
          <div className="form-banner-error" role="alert">
            {actionError}
          </div>
        ) : null}

        {activeTab === 'current' ? (
          <section aria-label="متاجر عملي الحالية" className="nataj-emp-cards-col">
            {myStoresQuery.isPending && currentWorkplaces.length === 0 ? (
              <LoadingState label="جاري تحميل متاجر العمل..." />
            ) : currentWorkplaces.length === 0 ? (
              <section className="dashboard-card">
                <EmptyState
                  title="لا توجد متاجر عمل نشطة حاليًا"
                  description="عند قبول دعوة انضمام من أحد أصحاب المتاجر، سيظهر المتجر هنا بصلاحياتك."
                />
                <div style={{ marginTop: '1rem', textAlign: 'center' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setActiveTab('invitations')}
                  >
                    عرض دعوات الانضمام
                  </button>
                </div>
              </section>
            ) : (
              currentWorkplaces.map((emp) => {
                const storeMeta = storesById.get(emp.storeId);
                const storeName =
                  emp.storeName ?? storeMeta?.name ?? `متجر #${emp.storeId}`;
                const initial = storeName.trim().charAt(0) || 'م';

                return (
                  <article key={emp.storeId} className="nataj-work-card">
                    <div className="nataj-work-card-main">
                      {storeMeta?.logo ? (
                        <img
                          src={storeMeta.logo}
                          alt={storeName}
                          className="nataj-work-avatar"
                        />
                      ) : (
                        <span className="nataj-work-avatar-fallback">{initial}</span>
                      )}

                      <div className="nataj-work-info">
                        <div className="nataj-work-title-row">
                          <h2>{storeName}</h2>
                          <span className="nataj-work-role-badge">موظف متجر</span>
                        </div>
                        <p className="nataj-work-desc">
                          {storeMeta?.description ??
                            'متجر عضو مسجل في منصة نتاج للأسر المنتجة'}
                        </p>
                        {emp.permissions.length > 0 ? (
                          <div className="nataj-perm-chips-wrap" style={{ marginTop: '0.35rem' }}>
                            {emp.permissions.map((perm) => (
                              <span key={perm} className="nataj-perm-item-chip">
                                <TagIcon size={12} />
                                <span>
                                  {EMPLOYEE_PERMISSION_LABELS[
                                    perm as StoreEmployeePermission
                                  ] ?? perm}
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="nataj-work-actions">
                      <Link
                        to={`/store/${emp.storeId}`}
                        className="nataj-sage-pill"
                      >
                        <StoreIcon size={17} />
                        <span>لوحة المتجر</span>
                      </Link>
                      <button
                        type="button"
                        className="nataj-leave-work-btn"
                        onClick={() => {
                          setLeaveError(null);
                          setLeaveStoreTarget({
                            storeId: emp.storeId,
                            storeName,
                          });
                        }}
                      >
                        <LogoutIcon size={17} />
                        <span>الخروج من العمل</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        ) : null}

        {activeTab === 'invitations' ? (
          <section aria-label="دعوات الانضمام للمتاجر" className="nataj-emp-cards-col">
            <div className="nataj-subfilter-row">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'pending', label: 'قيد الانتظار' },
                  { id: 'active', label: 'المقبولة' },
                  { id: 'rejected', label: 'المرفوضة' },
                ] as { id: InvitationSubFilter; label: string }[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={`nataj-subfilter-chip${inviteFilter === chip.id ? ' active' : ''}`}
                  onClick={() => setInviteFilter(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {invitationsQuery.isPending ? (
              <LoadingState label="جاري تحميل دعوات العمل..." />
            ) : invitationsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل دعوات العمل."
                onRetry={() => void invitationsQuery.refetch()}
              />
            ) : filteredInvitations.length === 0 ? (
              <section className="dashboard-card">
                <EmptyState
                  title="لا توجد دعوات عمل حاليًا"
                  description="عندما يدعوك مالك متجر للانضمام إلى فريقه ستظهر الدعوة هنا للقبول أو الرفض."
                />
              </section>
            ) : (
              filteredInvitations.map((invitation) => {
                const isPending = invitation.employment_status === 'pending';
                const storeTitle =
                  invitation.store_name ?? `متجر #${invitation.store_id}`;

                if (isPending) {
                  return (
                    <article key={invitation.id} className="nataj-invite-featured-card">
                      <div className="nataj-invite-hero">
                        <EnvelopeInvitationIllustration size={150} />
                        <h2>دعوة عمل بالمتجر</h2>
                        <p>
                          قام أحد أصحاب المتاجر بدعوتك للانضمام إلى فريق عمله كموظف متجر.
                        </p>
                        <span className="status-badge pending">
                          <ClockIcon size={15} />
                          <span>حالة الدعوة: {EMPLOYEE_STATUS_LABELS.pending}</span>
                        </span>
                      </div>

                      <div className="nataj-invite-details-box">
                        <span className="nataj-invite-floating-tag">تفاصيل الدعوة</span>

                        <div className="nataj-invite-detail-rows">
                          <div className="nataj-invite-detail-row">
                            <span className="nataj-invite-row-label">
                              <StoreIcon size={18} />
                              <span>اسم المتجر</span>
                            </span>
                            <strong>{storeTitle}</strong>
                          </div>

                          {invitation.owner_name ? (
                            <div className="nataj-invite-detail-row">
                              <span className="nataj-invite-row-label">
                                <UserIcon size={18} />
                                <span>صاحب المتجر</span>
                              </span>
                              <strong>{invitation.owner_name}</strong>
                            </div>
                          ) : null}

                          <div className="nataj-invite-detail-row">
                            <span className="nataj-invite-row-label">
                              <TagIcon size={18} />
                              <span>الصلاحيات المقترحة</span>
                            </span>
                            <div className="nataj-perm-chips-wrap">
                              {invitation.permissions.map((perm) => (
                                <span key={perm} className="nataj-perm-item-chip">
                                  {EMPLOYEE_PERMISSION_LABELS[
                                    perm as StoreEmployeePermission
                                  ] ?? perm}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="nataj-invite-detail-row">
                            <span className="nataj-invite-row-label">
                              <ClockIcon size={18} />
                              <span>حالة الدعوة</span>
                            </span>
                            <strong>{EMPLOYEE_STATUS_LABELS[invitation.employment_status]}</strong>
                          </div>
                        </div>
                      </div>

                      <div className="nataj-invite-decision-bar">
                        <button
                          type="button"
                          className="nataj-confirm-btn-primary"
                          disabled={respondMutation.isPending}
                          onClick={() => void handleRespond(invitation, 'accept')}
                        >
                          <CheckIcon size={18} />
                          <span>قبول الدعوة</span>
                        </button>
                        <button
                          type="button"
                          className="nataj-invite-reject-btn"
                          disabled={respondMutation.isPending}
                          onClick={() => void handleRespond(invitation, 'reject')}
                        >
                          <CloseIcon size={17} />
                          <span>رفض الدعوة</span>
                        </button>
                      </div>
                    </article>
                  );
                }

                return (
                  <article key={invitation.id} className="nataj-work-card">
                    <div className="nataj-work-card-main">
                      <span className="nataj-work-avatar-fallback">
                        {storeTitle.trim().charAt(0) || 'م'}
                      </span>
                      <div className="nataj-work-info">
                        <div className="nataj-work-title-row">
                          <h2>{storeTitle}</h2>
                          <span className={`status-badge ${invitation.employment_status}`}>
                            {invitation.employment_status === 'active' ? (
                              <CheckCircleIcon size={14} />
                            ) : (
                              <CloseIcon size={13} />
                            )}
                            <span>
                              {EMPLOYEE_STATUS_LABELS[invitation.employment_status]}
                            </span>
                          </span>
                        </div>
                        {invitation.owner_name ? (
                          <p className="nataj-work-desc">
                            دعوة من: {invitation.owner_name}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {invitation.employment_status === 'active' ? (
                      <Link
                        to={`/store/${invitation.store_id}`}
                        className="nataj-sage-pill"
                      >
                        <StoreIcon size={17} />
                        <span>فتح لوحة المتجر</span>
                      </Link>
                    ) : null}
                  </article>
                );
              })
            )}
          </section>
        ) : null}

        {activeTab === 'previous' ? (
          <section aria-label="متاجر عملي السابقة" className="nataj-emp-cards-col">
            {invitationsQuery.isPending ? (
              <LoadingState label="جاري تحميل السجل السابق..." />
            ) : previousWorkplaces.length === 0 ? (
              <section className="dashboard-card">
                <EmptyState
                  title="لا توجد متاجر عمل سابقة"
                  description="ستظهر هنا المتاجر التي انتهت علاقة عملك بها أو الدعوات المرفوضة."
                />
              </section>
            ) : (
              previousWorkplaces.map((item) => {
                const title = item.store_name ?? `متجر #${item.store_id}`;
                return (
                  <article key={item.id} className="nataj-work-card">
                    <div className="nataj-work-card-main">
                      <span className="nataj-work-avatar-fallback">
                        {title.trim().charAt(0) || 'م'}
                      </span>
                      <div className="nataj-work-info">
                        <h2>{title}</h2>
                        {item.owner_name ? (
                          <p className="nataj-work-desc">صاحب المتجر: {item.owner_name}</p>
                        ) : null}
                      </div>
                    </div>

                    <span className={`status-badge ${item.employment_status}`}>
                      {item.employment_status === 'ended'
                        ? 'انتهت علاقة العمل'
                        : 'تم رفض الدعوة'}
                    </span>
                  </article>
                );
              })
            )}
          </section>
        ) : null}
      </main>

      <ActionConfirmModal
        isOpen={Boolean(leaveStoreTarget)}
        title="الخروج من العمل"
        icon={<LogoutIcon size={22} />}
        description={`هل أنت متأكد من إنهاء علاقة عملك في متجر «${leaveStoreTarget?.storeName ?? ''}»؟ لن تتمكن بعدها من الوصول إلى لوحة المتجر.`}
        danger
        confirmLabel="تأكيد الخروج"
        cancelLabel="تراجع"
        isPending={leaveMutation.isPending}
        errorMessage={leaveError}
        onConfirm={() => {
          if (leaveStoreTarget) {
            leaveMutation.mutate(leaveStoreTarget.storeId);
          }
        }}
        onClose={() => {
          setLeaveStoreTarget(null);
          setLeaveError(null);
        }}
      />
    </div>
  );
}
