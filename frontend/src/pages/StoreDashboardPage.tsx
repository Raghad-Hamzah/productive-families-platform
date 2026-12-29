import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  BarChartIcon,
  ChatIcon,
  ChevronLeftIcon,
  ClipboardOrdersIcon,
  FollowPersonIcon,
  GroupIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  StoreIcon,
  SupportIcon,
  TagIcon,
  TrashIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { updateStore } from '../services/storesService';
import type { StoreEmployeePermission } from '../types/stores';
import { extractSubmissionError } from '../utils/formErrors';
import {
  EMPLOYEE_PERMISSION_LABELS,
  STORE_STATUS_LABELS,
} from './storeLabels';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';

type DashboardMenuItem = {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
};

export function StoreDashboardPage() {
  const { refreshSession } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const routeState =
    (location.state as { successMessage?: string } | null) ?? null;

  const { activeStoreId, myStoresQuery, storeQuery, isOwner, employeeAccess } =
    useActiveStore();

  const [featureError, setFeatureError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disableError, setDisableError] = useState<string | null>(null);
  const [infoDialog, setInfoDialog] = useState<{
    title: string;
    description: string;
    icon: ReactNode;
  } | null>(null);

  const toggleActiveMutation = useMutation({
    mutationFn: (nextActive: boolean) =>
      updateStore(activeStoreId!, { is_active: nextActive }),
  });

  async function handleConfirmDisable() {
    if (!activeStoreId) return;
    setDisableError(null);

    try {
      await toggleActiveMutation.mutateAsync(false);
      await queryClient.invalidateQueries({
        queryKey: ['stores', 'detail', activeStoreId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['stores', 'my'],
      });
      await refreshSession();
      setDisableModalOpen(false);
      setStatusMessage(
        'تم تعطيل المتجر وإخفاؤه مؤقتًا عن الزوار والعملاء. يمكنك إعادة تفعيله في أي وقت.',
      );
    } catch (error) {
      setDisableError(
        extractSubmissionError(error, 'تعذر تعطيل المتجر حاليًا.').message,
      );
    }
  }

  async function handleReactivateStore() {
    if (!activeStoreId) return;
    setStatusMessage(null);
    setFeatureError(null);

    try {
      await toggleActiveMutation.mutateAsync(true);
      await queryClient.invalidateQueries({
        queryKey: ['stores', 'detail', activeStoreId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['stores', 'my'],
      });
      await refreshSession();
      setStatusMessage('تمت إعادة تفعيل المتجر بنجاح.');
    } catch (error) {
      setFeatureError(
        extractSubmissionError(error, 'تعذر إعادة تفعيل المتجر حاليًا.').message,
      );
    }
  }

  if (!activeStoreId && myStoresQuery.isPending) {
    return <LoadingState label="جاري تحميل متاجرك..." />;
  }

  if (!activeStoreId) {
    return (
      <div className="nataj-botanical-page">
        <BotanicalCorners />
        <main className="nataj-page-container">
          <section className="dashboard-card">
            <EmptyState
              title="لا يوجد متجر محدد لإدارته"
              description="يمكنك تقديم طلب فتح متجر جديد أو مراجعة دعوات العمل الموجهة إليك."
            />
            <div className="profile-actions-row" style={{ marginTop: '1rem' }}>
              <Link to="/stores/new" className="btn-primary">
                فتح متجر جديد
              </Link>
              <Link to="/store/my-work" className="btn-secondary">
                متاجر العمل والدعوات
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (storeQuery.isPending) {
    return <LoadingState label="جاري تحميل لوحة المتجر..." />;
  }

  if (storeQuery.isError || !storeQuery.data) {
    return (
      <ErrorState
        message={
          storeQuery.error instanceof Error
            ? storeQuery.error.message
            : 'تعذر تحميل بيانات المتجر.'
        }
        onRetry={() => void storeQuery.refetch()}
      />
    );
  }

  const store = storeQuery.data;
  const employeePermissions = new Set(employeeAccess?.permissions ?? []);

  const ownerMenuItems: DashboardMenuItem[] = [
    {
      id: 'products',
      label: 'المنتجات',
      icon: <ShoppingBagIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/products`),
    },
    {
      id: 'offers',
      label: 'العروض والمناسبات',
      icon: <TagIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/offers`),
    },
    {
      id: 'orders',
      label: 'الطلبات',
      icon: <ClipboardOrdersIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/orders`),
    },
    {
      id: 'messages',
      label: 'محادثات العملاء',
      icon: <ChatIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/messages`),
    },
    {
      id: 'details',
      label: 'إعدادات المتجر',
      icon: <StoreIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/details`),
    },
    {
      id: 'employees',
      label: 'الفريق والصلاحيات',
      icon: <GroupIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/employees`),
    },
    {
      id: 'followers',
      label: 'تفاعل المتجر',
      icon: <FollowPersonIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/followers`),
    },
    {
      id: 'documents',
      label: 'التوثيق والحسابات البنكية',
      icon: <ShieldCheckIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/documents`),
    },
    {
      id: 'analytics',
      label: 'التقارير والتحليلات',
      icon: <BarChartIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/analytics`),
    },
    {
      id: 'disable',
      label: 'تعطيل المتجر مؤقتًا',
      icon: <TrashIcon size={24} />,
      onSelect: () => {
        setDisableError(null);
        setDisableModalOpen(true);
      },
    },
    {
      id: 'support',
      label: 'دعم الإدارة',
      icon: <SupportIcon size={24} />,
      onSelect: () => navigate(`/store/${store.id}/support`),
    },
  ];

  const employeeMenuItems: DashboardMenuItem[] = [
    ...(employeePermissions.has('manage_products') ? [ownerMenuItems[0]] : []),
    ...(employeePermissions.has('manage_products') ||
    employeePermissions.has('manage_campaign_products')
      ? [ownerMenuItems[1]]
      : []),
    ...(employeePermissions.has('manage_orders') ? [ownerMenuItems[2]] : []),
    ...(employeePermissions.has('reply_to_conversations')
      ? [ownerMenuItems[3]]
      : []),
    ...(employeePermissions.has('view_analytics') ? [ownerMenuItems[8]] : []),
    ownerMenuItems[10],
  ];

  const menuItems = isOwner ? ownerMenuItems : employeeMenuItems;

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container nataj-store-dash-inner">
        <header className="nataj-dash-header">
          <div className="nataj-dash-header-spacer" aria-hidden="true" />

          <div className="nataj-dash-title-center">
            <h1>لوحة تحكم المتجر</h1>
            <p className="nataj-dash-store-meta">
              <span>لوحة المتجر: {store.name}</span>
              <span className={`status-badge ${store.status}`}>
                {STORE_STATUS_LABELS[store.status]}
              </span>
              <span className="role-pill">
                <StoreIcon size={14} />
                <span>{isOwner ? 'مالك المتجر' : 'موظف بالمتجر'}</span>
              </span>
            </p>
          </div>

          <Link
            to={store.is_active ? `/stores/${store.id}` : '/profile'}
            className="nataj-round-back-btn"
            aria-label="العودة"
            title="العودة"
          >
            <ChevronLeftIcon size={24} />
          </Link>
        </header>

        {routeState?.successMessage ? (
          <div className="form-banner-success" role="status">
            {routeState.successMessage}
          </div>
        ) : null}

        {statusMessage ? (
          <div className="form-banner-success" role="status">
            {statusMessage}
          </div>
        ) : null}

        {featureError ? (
          <div className="form-banner-error" role="alert">
            {featureError}
          </div>
        ) : null}

        {!store.is_active && isOwner ? (
          <div className="form-banner-info" role="status">
            <span>
              هذا المتجر معطّل حاليًا ومخفي عن الزوار. يمكنك إعادة تفعيله في أي وقت.
            </span>
            <button
              type="button"
              className="btn-primary"
              disabled={toggleActiveMutation.isPending}
              onClick={() => void handleReactivateStore()}
            >
              {toggleActiveMutation.isPending ? 'جاري التفعيل...' : 'إعادة تفعيل المتجر'}
            </button>
          </div>
        ) : null}

        {store.status === 'pending' && isOwner ? (
          <div className="form-banner-info" role="status">
            <span>
              متجرك حاليًا قيد المراجعة من الإدارة. يرجى التأكد من رفع وثائق التحقق المطلوبة لإتمام الاعتماد.
            </span>
            <Link to={`/store/${store.id}/documents`} className="btn-secondary">
              وثائق التحقق
            </Link>
          </div>
        ) : null}

        {!isOwner ? (
          <section className="dashboard-card">
            <h2>صلاحياتي في هذا المتجر</h2>
            <p className="form-subtitle">
              أنت تعمل في متجر «{store.name}» وفق الصلاحيات المخصصة لهذا المتجر فقط:
            </p>

            {employeeAccess && employeeAccess.permissions.length > 0 ? (
              <div className="filter-chips">
                {employeeAccess.permissions.map((perm) => (
                  <span key={perm} className="role-pill">
                    <TagIcon size={14} />
                    <span>
                      {EMPLOYEE_PERMISSION_LABELS[perm as StoreEmployeePermission] ??
                        perm}
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <EmptyState
                title="لا توجد صلاحيات مفعلة حاليًا"
                description="تواصل مع مالك المتجر لتفعيل صلاحياتك لهذا المتجر."
              />
            )}
          </section>
        ) : null}

        <section
          aria-label="خيارات إدارة المتجر"
          className="nataj-menu-card"
        >
          <nav aria-label="قائمة لوحة تحكم المتجر" className="nataj-menu-list">
            {menuItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="nataj-menu-row"
                onClick={item.onSelect}
              >
                <div className="nataj-menu-row-main">
                  <span className="nataj-menu-icon-badge">{item.icon}</span>
                  <span className="nataj-menu-row-label">{item.label}</span>
                </div>
                <span className="nataj-menu-chevron">
                  <ChevronLeftIcon size={20} />
                </span>
              </button>
            ))}
          </nav>
        </section>
      </main>

      <ActionConfirmModal
        isOpen={disableModalOpen}
        title="تعطيل المتجر"
        icon={<StoreIcon size={22} />}
        description="سيؤدي هذا الإجراء إلى تعطيل المتجر وإخفائه مؤقتًا عن الزوار والعملاء دون حذفه نهائيًا، ويمكنك إعادة تفعيله لاحقًا."
        confirmLabel="تأكيد التعطيل"
        cancelLabel="إلغاء"
        isPending={toggleActiveMutation.isPending}
        errorMessage={disableError}
        onConfirm={() => void handleConfirmDisable()}
        onClose={() => setDisableModalOpen(false)}
      />

      <ActionConfirmModal
        isOpen={Boolean(infoDialog)}
        title={infoDialog?.title ?? ''}
        icon={infoDialog?.icon}
        description={infoDialog?.description ?? ''}
        infoOnly
        cancelLabel="إغلاق"
        onClose={() => setInfoDialog(null)}
      />
    </div>
  );
}
