import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  AddCircleIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  CloseIcon,
  GroupIcon,
  PersonAddIcon,
  SearchIcon,
  ShieldCheckIcon,
  TrashIcon,
  TuneIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { inviteEmployeeSchema } from '../schemas/storeManagementSchemas';
import {
  inviteStoreEmployee,
  listStoreActivityLogs,
  listStoreEmployees,
  searchEmployeeCandidates,
  updateStoreEmployee,
  type EmployeeCandidateItem,
  type StoreEmployeeItem,
} from '../services/storeManagementService';
import type { StoreEmployeePermission } from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import {
  APPROVED_EMPLOYEE_PERMISSIONS,
  EMPLOYEE_PERMISSION_LABELS,
  EMPLOYEE_STATUS_LABELS,
} from './storeLabels';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';

function PermissionsChecklist({
  idPrefix,
  title,
  selected,
  onChange,
}: {
  idPrefix: string;
  title: string;
  selected: StoreEmployeePermission[];
  onChange: (next: StoreEmployeePermission[]) => void;
}) {
  const allSelected =
    APPROVED_EMPLOYEE_PERMISSIONS.length > 0 &&
    APPROVED_EMPLOYEE_PERMISSIONS.every((perm) => selected.includes(perm));

  function toggleOne(perm: StoreEmployeePermission) {
    if (selected.includes(perm)) {
      onChange(selected.filter((item) => item !== perm));
    } else {
      onChange([...selected, perm]);
    }
  }

  return (
    <div className="nataj-perms-box">
      <div className="nataj-perms-box-head">
        <span className="nataj-perms-box-title">{title}</span>
        <label className="nataj-select-all-check">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(event) => {
              onChange(
                event.target.checked ? [...APPROVED_EMPLOYEE_PERMISSIONS] : [],
              );
            }}
          />
          <span>تحديد كل الصلاحيات</span>
        </label>
      </div>

      <div className="nataj-perms-box-grid">
        {APPROVED_EMPLOYEE_PERMISSIONS.map((perm) => (
          <label
            key={perm}
            htmlFor={`${idPrefix}-${perm}`}
            className="nataj-perm-tile"
          >
            <input
              id={`${idPrefix}-${perm}`}
              type="checkbox"
              checked={selected.includes(perm)}
              onChange={() => toggleOne(perm)}
            />
            <span>{EMPLOYEE_PERMISSION_LABELS[perm]}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

const ACTIVITY_ACTION_LABELS: Record<string, string> = {
  create_product: 'إضافة منتج',
  update_product: 'تعديل منتج',
  delete_product: 'حذف / أرشفة منتج',
  create_offer: 'إنشاء عرض',
  update_offer: 'تعديل عرض',
  cancel_offer: 'إلغاء عرض',
  upload_verification_document: 'رفع وثيقة تحقق',
  update_store: 'تحديث بيانات المتجر',
  invite_employee: 'دعوة موظف',
  update_employee: 'تحديث صلاحيات موظف',
  add_campaign_product: 'إضافة منتج لحملة مناسبات ومواسم',
  remove_campaign_product: 'إزالة منتج من حملة مناسبات ومواسم',
};

const ACTIVITY_TARGET_LABELS: Record<string, string> = {
  product: 'منتج',
  offer: 'عرض',
  store: 'متجر',
  order: 'طلب',
  verificationdocument: 'وثيقة تحقق',
  storeemployee: 'موظف',
  campaign: 'حملة مناسبات ومواسم',
};

function formatActivityDate(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ar-YE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StoreEmployeesPage() {
  const queryClient = useQueryClient();
  const { activeStoreId, myStoresQuery, storeQuery, isOwner } = useActiveStore();

  const [sectionTab, setSectionTab] = useState<'employees' | 'activity'>(
    'employees',
  );
  const [activityFilterUserId, setActivityFilterUserId] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [selectedCandidate, setSelectedCandidate] =
    useState<EmployeeCandidateItem | null>(null);
  const [invitePermissions, setInvitePermissions] = useState<
    StoreEmployeePermission[]
  >(['manage_products']);
  const [inviteFieldErrors, setInviteFieldErrors] = useState<FieldErrorMap>({});
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [editingEmployee, setEditingEmployee] =
    useState<StoreEmployeeItem | null>(null);
  const [editPermissions, setEditPermissions] = useState<
    StoreEmployeePermission[]
  >([]);
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editError, setEditError] = useState<string | null>(null);

  const [removingEmployee, setRemovingEmployee] =
    useState<StoreEmployeeItem | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const employeesQuery = useQuery({
    queryKey: ['store-employees', activeStoreId],
    queryFn: () => listStoreEmployees(activeStoreId!),
    enabled: Boolean(activeStoreId && isOwner),
  });

  const candidatesQuery = useQuery({
    queryKey: ['store-employee-candidates', activeStoreId, inviteEmail.trim()],
    queryFn: () =>
      searchEmployeeCandidates(activeStoreId!, inviteEmail.trim()),
    enabled: Boolean(
      activeStoreId &&
        isOwner &&
        addOpen &&
        inviteEmail.trim().length >= 2 &&
        !selectedCandidate,
    ),
    retry: false,
  });

  const activityLogsQuery = useQuery({
    queryKey: ['store-activity-logs', activeStoreId, activityFilterUserId],
    queryFn: () =>
      listStoreActivityLogs(
        activeStoreId!,
        activityFilterUserId > 0 ? activityFilterUserId : undefined,
      ),
    enabled: Boolean(activeStoreId && isOwner && sectionTab === 'activity'),
    retry: false,
  });

  const inviteMutation = useMutation({
    mutationFn: (payload: Parameters<typeof inviteStoreEmployee>[1]) =>
      inviteStoreEmployee(activeStoreId!, payload),
  });

  const updateMutation = useMutation({
    mutationFn: (params: {
      employeeId: number;
      payload: Parameters<typeof updateStoreEmployee>[2];
    }) => updateStoreEmployee(activeStoreId!, params.employeeId, params.payload),
  });

  async function refreshEmployees() {
    await queryClient.invalidateQueries({
      queryKey: ['store-employees', activeStoreId],
    });
  }

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeStoreId) return;

    setInviteError(null);
    setBannerSuccess(null);

    const rawInput = inviteEmail.trim();
    const resolvedEmail = selectedCandidate?.email || (rawInput.includes('@') && !rawInput.startsWith('@') ? rawInput : '');
    const resolvedUsername =
      selectedCandidate?.username ||
      (rawInput.startsWith('@') ? rawInput.replace(/^@+/, '') : '');

    if (!rawInput && !selectedCandidate) {
      setInviteFieldErrors({
        email: 'يرجى إدخال البريد الإلكتروني أو اسم المستخدم أو الاسم للبحث.',
      });
      return;
    }

    if (invitePermissions.length === 0) {
      setInviteFieldErrors({
        permissions: 'يجب تحديد صلاحية واحدة على الأقل للموظف.',
      });
      return;
    }

    if (resolvedEmail) {
      const parsed = inviteEmployeeSchema.safeParse({
        email: resolvedEmail,
        permissions: invitePermissions,
      });
      if (!parsed.success) {
        setInviteFieldErrors(mapZodErrorToFieldErrors(parsed.error));
        return;
      }
    }

    setInviteFieldErrors({});

    try {
      await inviteMutation.mutateAsync({
        ...(resolvedEmail ? { email: resolvedEmail } : {}),
        ...(resolvedUsername ? { username: resolvedUsername } : {}),
        ...(!resolvedEmail && !resolvedUsername
          ? { identifier: rawInput }
          : {}),
        ...(selectedCandidate?.id ? { user_id: selectedCandidate.id } : {}),
        permissions: invitePermissions,
      });
      await refreshEmployees();
      setInviteEmail('');
      setSelectedCandidate(null);
      setInvitePermissions(['manage_products']);
      setAddOpen(false);
      setBannerSuccess('تم إرسال دعوة العمل للموظف بنجاح.');
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر إرسال دعوة الموظف. تأكد من تسجيل المستخدم مسبقًا في المنصة.',
      );
      setInviteError(parsedError.message);
      setInviteFieldErrors(parsedError.fieldErrors);
    }
  }

  function openEditModal(emp: StoreEmployeeItem) {
    setEditingEmployee(emp);
    setEditPermissions(emp.permissions);
    setEditStatus(emp.employment_status === 'suspended' ? 'suspended' : 'active');
    setEditError(null);
  }

  async function handleSaveEdit() {
    if (!editingEmployee) return;
    setEditError(null);
    setBannerSuccess(null);

    if (editPermissions.length === 0) {
      setEditError('يجب تحديد صلاحية واحدة على الأقل للموظف.');
      return;
    }

    const canChangeStatus =
      editingEmployee.employment_status === 'active' ||
      editingEmployee.employment_status === 'suspended';

    try {
      await updateMutation.mutateAsync({
        employeeId: editingEmployee.id,
        payload: {
          permissions: editPermissions,
          ...(canChangeStatus && editStatus !== editingEmployee.employment_status
            ? { employment_status: editStatus }
            : {}),
        },
      });
      await refreshEmployees();
      setEditingEmployee(null);
      setBannerSuccess('تم تحديث صلاحيات الموظف بنجاح.');
    } catch (error) {
      setEditError(
        extractSubmissionError(error, 'تعذر تحديث صلاحيات الموظف.').message,
      );
    }
  }

  async function handleConfirmRemove() {
    if (!removingEmployee) return;
    setRemoveError(null);
    setBannerError(null);

    try {
      await updateMutation.mutateAsync({
        employeeId: removingEmployee.id,
        payload: { employment_status: 'ended' },
      });
      await refreshEmployees();
      setRemovingEmployee(null);
      setBannerSuccess('تم إنهاء علاقة عمل الموظف بالمتجر.');
    } catch (error) {
      setRemoveError(
        extractSubmissionError(error, 'تعذر إنهاء علاقة عمل الموظف.').message,
      );
    }
  }

  if (!activeStoreId && myStoresQuery.isPending) {
    return <LoadingState label="جاري تحميل قائمة الموظفين..." />;
  }

  if (!activeStoreId) {
    return <EmptyState title="لا يوجد متجر محدد" />;
  }

  if (storeQuery.isPending) {
    return <LoadingState label="جاري تحميل المتجر..." />;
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

  if (!isOwner) {
    return (
      <div className="nataj-botanical-page">
        <BotanicalCorners />
        <main className="nataj-page-container">
          <section className="dashboard-card">
            <EmptyState
              title="إدارة الموظفين متاحة لمالك المتجر فقط"
              description="لا يملك الموظفون صلاحية دعوة أو تعديل موظفي المتجر."
            />
            <div style={{ marginTop: '1rem', textAlign: 'center' }}>
              <Link to={`/store/${store.id}`} className="btn-primary">
                العودة للوحة المتجر
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredEmployees = (employeesQuery.data ?? []).filter((emp) => {
    if (!normalizedQuery) return true;
    const target = `${emp.user_name ?? ''} ${emp.user_username ?? ''} ${emp.user_email ?? ''} #${emp.id}`.toLowerCase();
    return target.includes(normalizedQuery);
  });

  const filteredActivityLogs = (activityLogsQuery.data ?? []).filter((log) => {
    if (activityFilterUserId <= 0) return true;
    return log.actor_id === activityFilterUserId;
  });

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container">
        <header className="nataj-subpage-header nataj-emp-header">
          <button
            type="button"
            className="nataj-primary-pill-btn"
            onClick={() => {
              setInviteError(null);
              setInviteFieldErrors({});
              setAddOpen(true);
            }}
          >
            <AddCircleIcon size={20} />
            <span>إضافة موظف</span>
          </button>

          <div className="nataj-subpage-heading">
            <GroupIcon size={30} />
            <h1>إدارة موظفي المتجر</h1>
          </div>

          <Link
            to={`/store/${store.id}`}
            className="nataj-round-back-btn"
            aria-label="العودة"
            title="العودة"
          >
            <ChevronLeftIcon size={24} />
          </Link>
        </header>

        {bannerSuccess ? (
          <div className="form-banner-success" role="status">
            {bannerSuccess}
          </div>
        ) : null}

        {bannerError ? (
          <div className="form-banner-error" role="alert">
            {bannerError}
          </div>
        ) : null}

        <div
          role="tablist"
          aria-label="أقسام إدارة الموظفين"
          style={{
            display: 'flex',
            gap: '0.5rem',
            marginBottom: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'employees'}
            className={
              sectionTab === 'employees'
                ? 'nataj-olive-pill'
                : 'nataj-sage-pill'
            }
            onClick={() => setSectionTab('employees')}
          >
            الموظفون والصلاحيات
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'activity'}
            className={
              sectionTab === 'activity'
                ? 'nataj-olive-pill'
                : 'nataj-sage-pill'
            }
            onClick={() => setSectionTab('activity')}
          >
            سجل نشاط الموظفين
          </button>
        </div>

        {sectionTab === 'activity' ? (
          <section
            aria-label="سجل نشاط موظفي المتجر"
            className="nataj-table-card"
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                padding: '1rem 1.25rem 0.75rem',
              }}
            >
              <div>
                <h2 style={{ margin: '0 0 0.2rem', color: '#2f4329', fontSize: '1.1rem' }}>
                  سجل نشاط الموظفين
                </h2>
                <p style={{ margin: 0, color: '#5b6157', fontSize: '0.86rem' }}>
                  متابعة العمليات التي ينفذها موظفو المتجر حسب الصلاحيات الممنوحة
                </p>
              </div>

              <select
                aria-label="تصفية السجل حسب الموظف"
                className="nataj-pill-input"
                style={{ minWidth: '210px', width: 'auto' }}
                value={activityFilterUserId}
                onChange={(event) =>
                  setActivityFilterUserId(Number(event.target.value) || 0)
                }
              >
                <option value={0}>جميع الموظفين</option>
                {(employeesQuery.data ?? []).map((emp) => (
                  <option key={emp.id} value={emp.user_id}>
                    {emp.user_name ?? emp.user_email ?? `موظف #${emp.id}`}
                    {emp.user_username ? ` (@${emp.user_username.replace(/^@/, '')})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {activityLogsQuery.isPending ? (
              <LoadingState label="جاري تحميل سجل نشاط الموظفين..." />
            ) : activityLogsQuery.isError ? (
              <ErrorState
                message="تعذر تحميل سجل نشاط الموظفين حاليًا."
                onRetry={() => void activityLogsQuery.refetch()}
              />
            ) : filteredActivityLogs.length === 0 ? (
              <EmptyState
                title="لا توجد نشاطات مسجلة بعد"
                description="ستظهر هنا تلقائيًا العمليات التي ينفذها موظفو المتجر."
              />
            ) : (
              <div className="nataj-table-scroll">
                <table className="nataj-emp-table">
                  <thead>
                    <tr>
                      <th scope="col">اسم الموظف</th>
                      <th scope="col">العملية</th>
                      <th scope="col">العنصر / التفاصيل</th>
                      <th scope="col">التاريخ والوقت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivityLogs.map((log) => (
                      <tr key={log.id}>
                        <td>
                          <div className="nataj-emp-name-cell">
                            <strong>{log.actor_name}</strong>
                            {log.actor_username ? (
                              <span dir="ltr">
                                @{log.actor_username.replace(/^@/, '')}
                              </span>
                            ) : log.actor_email ? (
                              <span dir="ltr">{log.actor_email}</span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <strong>
                            {log.action_label ||
                              ACTIVITY_ACTION_LABELS[log.action.toLowerCase()] ||
                              log.action.replace(/_/g, ' ')}
                          </strong>
                        </td>
                        <td>
                          <span>
                            {log.target_label ||
                              ACTIVITY_TARGET_LABELS[
                                log.target_type.toLowerCase()
                              ] ||
                              log.target_type}
                            {log.target_id !== null ? ` #${log.target_id}` : ''}
                            {log.details ? ` — ${log.details}` : ''}
                          </span>
                        </td>
                        <td className="tabular-nums">
                          {formatActivityDate(log.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <>
        <div className="nataj-search-bar-wrap">
          <input
            type="search"
            className="nataj-search-pill"
            placeholder="ابحث عن موظف بالاسم أو @username أو البريد الإلكتروني..."
            aria-label="ابحث عن موظف"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          <span className="nataj-search-pill-icon">
            <SearchIcon size={20} />
          </span>
        </div>

        <section aria-label="قائمة موظفي المتجر" className="nataj-table-card">
          {employeesQuery.isPending ? (
            <LoadingState label="جاري تحميل قائمة الموظفين..." />
          ) : employeesQuery.isError ? (
            <ErrorState
              message="تعذر تحميل قائمة الموظفين."
              onRetry={() => void employeesQuery.refetch()}
            />
          ) : filteredEmployees.length === 0 ? (
            <EmptyState
              title="لا يوجد موظفون مطابقون حاليًا"
              description="يمكنك دعوة عضو مسجل بالمنصة وتحديد صلاحياته بدقة."
            />
          ) : (
            <div className="nataj-table-scroll">
              <table className="nataj-emp-table">
                <thead>
                  <tr>
                    <th scope="col">الموظف</th>
                    <th scope="col">الدور</th>
                    <th scope="col">الصلاحيات المحددة</th>
                    <th scope="col" className="text-center">حالة الدعوة</th>
                    <th scope="col" className="text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.map((emp) => {
                    const displayName =
                      emp.user_name ?? emp.user_email ?? `موظف #${emp.id}`;
                    const canModify =
                      emp.employment_status !== 'ended' &&
                      emp.employment_status !== 'rejected';
                    const hasAllPerms =
                      emp.permissions.length ===
                      APPROVED_EMPLOYEE_PERMISSIONS.length;

                    return (
                      <tr key={emp.id}>
                        <td>
                          <div className="nataj-emp-name-cell">
                            <strong>{displayName}</strong>
                            {emp.user_username ? (
                              <span dir="ltr" style={{ color: '#3d6e4c', fontWeight: 700 }}>
                                @{emp.user_username.replace(/^@/, '')}
                              </span>
                            ) : null}
                            {emp.user_email && emp.user_name ? (
                              <span dir="ltr">{emp.user_email}</span>
                            ) : null}
                          </div>
                        </td>

                        <td>
                          <span className="nataj-role-chip">موظف متجر</span>
                        </td>

                        <td>
                          <div className="nataj-perm-chips-wrap">
                            {hasAllPerms ? (
                              <span className="nataj-perm-all-chip">
                                <CheckCircleIcon size={16} />
                                <span>كل الصلاحيات المعتمدة</span>
                              </span>
                            ) : emp.permissions.length === 0 ? (
                              <span className="muted-line">لم تُحدد صلاحيات</span>
                            ) : (
                              emp.permissions.map((perm) => (
                                <span key={perm} className="nataj-perm-item-chip">
                                  {EMPLOYEE_PERMISSION_LABELS[perm] ?? perm}
                                </span>
                              ))
                            )}
                          </div>
                        </td>

                        <td className="text-center">
                          <span className={`status-badge ${emp.employment_status}`}>
                            {EMPLOYEE_STATUS_LABELS[emp.employment_status]}
                          </span>
                        </td>

                        <td className="text-center">
                          <div className="nataj-emp-actions-cell">
                            <button
                              type="button"
                              className="nataj-tune-btn"
                              disabled={!canModify}
                              onClick={() => openEditModal(emp)}
                            >
                              <TuneIcon size={17} />
                              <span>تعديل الصلاحيات</span>
                            </button>

                            {canModify ? (
                              <button
                                type="button"
                                className="nataj-trash-icon-btn"
                                aria-label={`إنهاء عمل ${displayName}`}
                                title="إنهاء عمل الموظف"
                                onClick={() => {
                                  setRemoveError(null);
                                  setRemovingEmployee(emp);
                                }}
                              >
                                <TrashIcon size={18} />
                              </button>
                            ) : null}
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
          </>
        )}
      </main>

      {addOpen ? (
        <div
          className="nataj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-emp-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setAddOpen(false);
            }
          }}
        >
          <div className="nataj-modal-card nataj-emp-modal">
            <div className="nataj-emp-modal-head">
              <div className="nataj-confirm-dialog-title-wrap">
                <span className="nataj-confirm-icon-badge">
                  <PersonAddIcon size={22} />
                </span>
                <h2 id="add-emp-modal-title" className="nataj-confirm-dialog-title">
                  إضافة موظف جديد
                </h2>
              </div>
              <button
                type="button"
                className="nataj-modal-close-btn"
                aria-label="إغلاق"
                onClick={() => setAddOpen(false)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            {inviteError ? (
              <div className="form-banner-error" role="alert">
                {inviteError}
              </div>
            ) : null}

            <form
              className="form-stack"
              onSubmit={(event) => void handleInviteSubmit(event)}
              noValidate
            >
              <div className="form-field">
                <label htmlFor="invite_employee_email">
                  البريد الإلكتروني للموظف أو @username أو الاسم الكامل (مسجل مسبقًا)
                </label>
                <input
                  id="invite_employee_email"
                  type="text"
                  className="nataj-pill-input"
                  placeholder="ابحث بالاسم أو @username أو employee@example.com..."
                  value={inviteEmail}
                  onChange={(event) => {
                    setInviteEmail(event.target.value);
                    setSelectedCandidate(null);
                  }}
                  required
                />
                {selectedCandidate ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      marginTop: '0.35rem',
                      padding: '0.45rem 0.75rem',
                      borderRadius: '12px',
                      backgroundColor: '#eef5ea',
                      border: '1px solid #b5caaa',
                      fontSize: '0.84rem',
                    }}
                  >
                    <span>
                      <strong>{selectedCandidate.full_name}</strong>
                      {selectedCandidate.username
                        ? ` (@${selectedCandidate.username.replace(/^@/, '')})`
                        : ''}{' '}
                      — {selectedCandidate.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCandidate(null);
                        setInviteEmail('');
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#9e2a25',
                        cursor: 'pointer',
                        fontWeight: 700,
                      }}
                    >
                      تغيير
                    </button>
                  </div>
                ) : candidatesQuery.data && candidatesQuery.data.length > 0 ? (
                  <div
                    role="listbox"
                    aria-label="نتائج البحث عن الموظف"
                    style={{
                      marginTop: '0.35rem',
                      border: '1px solid #d8d5cc',
                      borderRadius: '12px',
                      backgroundColor: '#ffffff',
                      maxHeight: '180px',
                      overflowY: 'auto',
                      boxShadow: '0 6px 16px rgba(40, 50, 40, 0.08)',
                    }}
                  >
                    {candidatesQuery.data.map((cand) => (
                      <button
                        key={cand.id || cand.email}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onClick={() => {
                          setSelectedCandidate(cand);
                          setInviteEmail(cand.email);
                          setInviteFieldErrors({});
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'right',
                          padding: '0.55rem 0.85rem',
                          border: 'none',
                          borderBottom: '1px solid #efeae0',
                          background: 'transparent',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.12rem',
                          fontFamily: 'inherit',
                        }}
                      >
                        <strong style={{ color: '#1f331e', fontSize: '0.9rem' }}>
                          {cand.full_name}
                          {cand.username ? (
                            <span
                              dir="ltr"
                              style={{
                                marginInlineStart: '0.45rem',
                                color: '#3d6e4c',
                                fontWeight: 600,
                              }}
                            >
                              @{cand.username.replace(/^@/, '')}
                            </span>
                          ) : null}
                        </strong>
                        <span
                          dir="ltr"
                          style={{ color: '#6b7166', fontSize: '0.8rem' }}
                        >
                          {cand.email}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {inviteFieldErrors.identifier || inviteFieldErrors.email ? (
                  <span className="field-error" role="alert">
                    {inviteFieldErrors.identifier ?? inviteFieldErrors.email}
                  </span>
                ) : null}
              </div>

              <PermissionsChecklist
                idPrefix="add-perm"
                title="الصلاحيات"
                selected={invitePermissions}
                onChange={setInvitePermissions}
              />

              {inviteFieldErrors.permissions ? (
                <span className="field-error" role="alert">
                  {inviteFieldErrors.permissions}
                </span>
              ) : null}

              <div className="nataj-confirm-dialog-actions">
                <button
                  type="button"
                  className="nataj-confirm-btn-cancel"
                  onClick={() => setAddOpen(false)}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="nataj-confirm-btn-primary"
                  disabled={inviteMutation.isPending}
                >
                  {inviteMutation.isPending ? 'جاري الإرسال...' : 'إرسال الدعوة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editingEmployee ? (
        <div
          className="nataj-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-perms-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setEditingEmployee(null);
            }
          }}
        >
          <div className="nataj-modal-card nataj-emp-modal">
            <div className="nataj-emp-modal-head">
              <div className="nataj-confirm-dialog-title-wrap">
                <span className="nataj-confirm-icon-badge">
                  <ShieldCheckIcon size={22} />
                </span>
                <div>
                  <h2 id="edit-perms-modal-title" className="nataj-confirm-dialog-title">
                    تعديل صلاحيات الموظف
                  </h2>
                  <p className="muted-line">
                    {editingEmployee.user_name ??
                      editingEmployee.user_email ??
                      `موظف #${editingEmployee.id}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="nataj-modal-close-btn"
                aria-label="إغلاق"
                onClick={() => setEditingEmployee(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            {editError ? (
              <div className="form-banner-error" role="alert">
                {editError}
              </div>
            ) : null}

            <PermissionsChecklist
              idPrefix="edit-perm"
              title="الصلاحيات المعتمدة"
              selected={editPermissions}
              onChange={setEditPermissions}
            />

            {editingEmployee.employment_status === 'active' ||
            editingEmployee.employment_status === 'suspended' ? (
              <div className="form-field">
                <label htmlFor="edit_employee_status">حالة العمل</label>
                <select
                  id="edit_employee_status"
                  className="nataj-pill-input"
                  value={editStatus}
                  onChange={(event) =>
                    setEditStatus(event.target.value as 'active' | 'suspended')
                  }
                >
                  <option value="active">نشط (مقبول)</option>
                  <option value="suspended">إيقاف مؤقت</option>
                </select>
              </div>
            ) : null}

            <div className="nataj-confirm-dialog-actions">
              <button
                type="button"
                className="nataj-confirm-btn-cancel"
                onClick={() => setEditingEmployee(null)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="nataj-confirm-btn-primary"
                disabled={updateMutation.isPending}
                onClick={() => void handleSaveEdit()}
              >
                {updateMutation.isPending ? 'جاري الحفظ...' : 'حفظ الصلاحيات'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ActionConfirmModal
        isOpen={Boolean(removingEmployee)}
        title="إنهاء عمل الموظف"
        icon={<TrashIcon size={22} />}
        description={`هل تريد إنهاء علاقة عمل ${
          removingEmployee?.user_name ??
          removingEmployee?.user_email ??
          'هذا الموظف'
        } مع المتجر؟ سيتم سحب صلاحياته فورًا.`}
        confirmLabel="تأكيد الإنهاء"
        cancelLabel="إلغاء"
        danger
        isPending={updateMutation.isPending}
        errorMessage={removeError}
        onConfirm={() => void handleConfirmRemove()}
        onClose={() => setRemovingEmployee(null)}
      />
    </div>
  );
}
