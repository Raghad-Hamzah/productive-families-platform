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
  listStoreEmployees,
  updateStoreEmployee,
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

export function StoreEmployeesPage() {
  const queryClient = useQueryClient();
  const { activeStoreId, myStoresQuery, storeQuery, isOwner } = useActiveStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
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

    const parsed = inviteEmployeeSchema.safeParse({
      email: inviteEmail,
      permissions: invitePermissions,
    });

    if (!parsed.success) {
      setInviteFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setInviteFieldErrors({});

    try {
      await inviteMutation.mutateAsync({
        email: parsed.data.email,
        permissions: parsed.data.permissions,
      });
      await refreshEmployees();
      setInviteEmail('');
      setInvitePermissions(['manage_products']);
      setAddOpen(false);
      setBannerSuccess('تم إرسال دعوة العمل للموظف بنجاح.');
    } catch (error) {
      const parsedError = extractSubmissionError(
        error,
        'تعذر إرسال دعوة الموظف. تأكد من تسجيل البريد الإلكتروني مسبقًا في المنصة.',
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
    const target = `${emp.user_name ?? ''} ${emp.user_email ?? ''} #${emp.id}`.toLowerCase();
    return target.includes(normalizedQuery);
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

        <div className="nataj-search-bar-wrap">
          <input
            type="search"
            className="nataj-search-pill"
            placeholder="ابحث عن موظف بالاسم أو البريد الإلكتروني..."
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
                            {emp.user_email && emp.user_name ? (
                              <span>{emp.user_email}</span>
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
                  البريد الإلكتروني للموظف (مسجل مسبقًا)
                </label>
                <input
                  id="invite_employee_email"
                  type="email"
                  className="nataj-pill-input"
                  placeholder="employee@example.com"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  required
                />
                {inviteFieldErrors.email ? (
                  <span className="field-error" role="alert">
                    {inviteFieldErrors.email}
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
