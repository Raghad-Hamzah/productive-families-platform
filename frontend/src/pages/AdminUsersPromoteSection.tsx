import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { CloseIcon, SearchIcon, ShieldCheckIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { ADMIN_PERMISSION_VALUES } from '../schemas/adminSchemas';
import {
  grantSupervisorPermission,
  listAdminUsers,
  updateAdminUserStatus,
  type AdminUserListItem,
} from '../services/adminService';
import type { AdminPermissionCode } from '../types/auth';
import { extractSubmissionError } from '../utils/formErrors';

export function AdminUsersPromoteSection({
  permissionLabels,
  onPromoted,
}: {
  permissionLabels: Record<AdminPermissionCode, string>;
  onPromoted: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [promoteTarget, setPromoteTarget] = useState<AdminUserListItem | null>(
    null,
  );
  const [selectedPermissions, setSelectedPermissions] = useState<
    AdminPermissionCode[]
  >(['manage_stores']);
  const [initialAdminPassword, setInitialAdminPassword] = useState('');
  const [confirmInitialPassword, setConfirmInitialPassword] = useState('');
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<AdminUserListItem | null>(
    null,
  );
  const [statusError, setStatusError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', searchInput.trim()],
    queryFn: () => listAdminUsers(searchInput.trim() || undefined),
    retry: false,
  });

  const grantMutation = useMutation({
    mutationFn: async (vars: {
      email: string;
      permissions: AdminPermissionCode[];
      initialAdminPassword?: string;
    }) => {
      for (let i = 0; i < vars.permissions.length; i += 1) {
        const code = vars.permissions[i];
        await grantSupervisorPermission({
          email: vars.email,
          permission_code: code,
          ...(i === 0 && vars.initialAdminPassword
            ? { initial_admin_password: vars.initialAdminPassword }
            : {}),
        });
      }
    },
    onSuccess: async (_res, vars) => {
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'supervisor-permissions'],
      });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      onPromoted(
        `تمت ترقية ${promoteTarget?.full_name || vars.email} ومنح ${vars.permissions.length} صلاحية بنجاح.`,
      );
      setPromoteTarget(null);
      setInitialAdminPassword('');
      setConfirmInitialPassword('');
      setPromoteError(null);
    },
    onError: (err) => {
      setPromoteError(
        extractSubmissionError(err, 'تعذر منح الصلاحية للمستخدم حاليًا.')
          .message,
      );
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (vars: { userId: number; isActive: boolean; label: string }) =>
      updateAdminUserStatus(vars.userId, vars.isActive),
    onSuccess: async (_res, vars) => {
      setStatusTarget(null);
      setStatusError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      onPromoted(
        vars.isActive
          ? `تم تفعيل حساب ${vars.label} بنجاح.`
          : `تم تعطيل حساب ${vars.label} بنجاح.`,
      );
    },
    onError: (err) => {
      setStatusTarget(null);
      setStatusError(
        extractSubmissionError(err, 'تعذر تحديث حالة الحساب حاليًا.').message,
      );
    },
  });

  function handleTogglePermission(code: AdminPermissionCode) {
    setSelectedPermissions((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  }

  function handleConfirmPromote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!promoteTarget) return;
    if (selectedPermissions.length === 0) {
      setPromoteError('يرجى اختيار صلاحية واحدة على الأقل.');
      return;
    }

    const existingSet = new Set(promoteTarget.admin_permissions ?? []);
    const newPermissions = selectedPermissions.filter(
      (code) => !existingSet.has(code),
    );
    if (newPermissions.length === 0) {
      setPromoteError('جميع الصلاحيات المحددة ممنوحة لهذا المستخدم مسبقًا.');
      return;
    }

    const needsInitialPassword = !promoteTarget.has_admin_password;
    if (needsInitialPassword) {
      if (initialAdminPassword.trim().length < 8) {
        setPromoteError(
          'يرجى إدخال كلمة مرور لوحة الإدارة المبدئية (8 أحرف على الأقل) للمشرف الجديد.',
        );
        return;
      }
      if (initialAdminPassword !== confirmInitialPassword) {
        setPromoteError('تأكيد كلمة المرور المبدئية غير متطابق.');
        return;
      }
    }

    setPromoteError(null);
    grantMutation.mutate({
      email: promoteTarget.email,
      permissions: newPermissions,
      ...(needsInitialPassword && initialAdminPassword
        ? { initialAdminPassword }
        : {}),
    });
  }

  const users = usersQuery.data ?? [];

  return (
    <section
      className="nataj-table-card"
      style={{ marginTop: '1.5rem' }}
      aria-label="جدول مستخدمي المنصة للترقية السريعة لمشرف"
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
          <h2 style={{ margin: '0 0 0.2rem', color: '#2f4329', fontSize: '1.15rem' }}>
            مستخدمو المنصة — الترقية السريعة لمشرف
          </h2>
          <p style={{ margin: 0, color: '#5b6157', fontSize: '0.88rem' }}>
            ابحثي بالاسم أو البريد الإلكتروني واضغطي «ترقية لمشرف» لمنح
            الصلاحيات مباشرة
          </p>
        </div>

        <div className="nataj-beige-search-pill" style={{ minWidth: '250px' }}>
          <SearchIcon size={17} />
          <input
            type="search"
            aria-label="ابحث في مستخدمي المنصة"
            placeholder="ابحث بالاسم أو البريد..."
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>
      </div>

      {statusError ? (
        <div
          className="form-banner-error"
          role="alert"
          style={{ margin: '0 1.25rem 0.75rem' }}
        >
          {statusError}
        </div>
      ) : null}

      {usersQuery.isPending ? (
        <LoadingState label="جارٍ تحميل مستخدمي المنصة..." />
      ) : usersQuery.isError ? (
        <ErrorState
          message="تعذر تحميل قائمة مستخدمي المنصة."
          onRetry={() => void usersQuery.refetch()}
        />
      ) : users.length === 0 ? (
        <EmptyState
          title="لا يوجد مستخدمون مطابقون"
          description="جرّبي البحث باسم أو بريد إلكتروني آخر."
        />
      ) : (
        <div className="nataj-table-scroll">
          <table className="nataj-emp-table">
            <thead>
              <tr>
                <th scope="col">الاسم</th>
                <th scope="col">البريد الإلكتروني</th>
                <th scope="col" className="text-center">
                  الحالة
                </th>
                <th scope="col" className="text-center">
                  الإجراء
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.full_name || 'مستخدم'}</strong>
                    {item.is_superuser ? (
                      <span
                        className="nataj-camp-status-pill is-active"
                        style={{ marginInlineStart: '0.5rem' }}
                      >
                        مدير نظام
                      </span>
                    ) : null}
                  </td>
                  <td dir="ltr">{item.email}</td>
                  <td className="text-center">
                    <span
                      className={`nataj-camp-status-pill ${item.is_active ? 'is-active' : 'is-paused'}`}
                    >
                      {item.is_active ? 'نشط' : 'غير نشط'}
                    </span>
                  </td>
                  <td className="text-center">
                    {!item.is_superuser ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexWrap: 'wrap',
                          gap: '0.45rem',
                        }}
                      >
                        <button
                          type="button"
                          className="nataj-olive-pill"
                          style={{ padding: '0.38rem 0.85rem', fontSize: '0.84rem' }}
                          onClick={() => {
                            setPromoteTarget(item);
                            const existing = item.admin_permissions ?? [];
                            setSelectedPermissions(
                              existing.length > 0 ? existing : ['manage_stores'],
                            );
                            setInitialAdminPassword('');
                            setConfirmInitialPassword('');
                            setPromoteError(null);
                          }}
                        >
                          <ShieldCheckIcon size={15} />
                          <span>ترقية لمشرف</span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{
                            padding: '0.36rem 0.78rem',
                            fontSize: '0.82rem',
                            color: item.is_active ? '#a62b2b' : '#1f4d1e',
                          }}
                          disabled={toggleStatusMutation.isPending}
                          onClick={() => {
                            setStatusError(null);
                            setStatusTarget(item);
                          }}
                        >
                          {item.is_active ? 'تعطيل الحساب' : 'تفعيل الحساب'}
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: '#6b7166', fontSize: '0.84rem' }}>
                        كامل الصلاحيات
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {promoteTarget ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setPromoteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="promote-user-heading"
            className="nataj-inline-modal"
            style={{ maxWidth: '520px', width: '100%' }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="promote-user-heading">
                ترقية {promoteTarget.full_name || promoteTarget.email} لمشرف
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setPromoteTarget(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmPromote}>
              <p style={{ margin: '0 0 0.75rem', color: '#4b5046' }}>
                البريد الإلكتروني:{' '}
                <strong dir="ltr">{promoteTarget.email}</strong>
              </p>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.5rem',
                  marginBottom: '1rem',
                }}
              >
                {ADMIN_PERMISSION_VALUES.map((code) => {
                  const alreadyGranted = Boolean(
                    promoteTarget.admin_permissions?.includes(code),
                  );
                  const isChecked =
                    alreadyGranted || selectedPermissions.includes(code);
                  return (
                    <label
                      key={code}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.45rem 0.65rem',
                        borderRadius: '10px',
                        border: '1px solid #dfd8ca',
                        backgroundColor: isChecked ? '#eef5e9' : '#faf8f3',
                        cursor: alreadyGranted ? 'default' : 'pointer',
                        fontSize: '0.86rem',
                        fontWeight: 600,
                        opacity: alreadyGranted ? 0.85 : 1,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={alreadyGranted}
                        onChange={() => handleTogglePermission(code)}
                      />
                      <span>
                        {permissionLabels[code] ?? code}
                        {alreadyGranted ? ' (ممنوحة)' : ''}
                      </span>
                    </label>
                  );
                })}
              </div>

              {!promoteTarget.has_admin_password ? (
                <div className="form-stack" style={{ marginBottom: '0.85rem' }}>
                  <div className="form-field">
                    <label htmlFor="promote_init_pass">
                      كلمة مرور لوحة الإدارة المبدئية (مطلوبة)
                    </label>
                    <input
                      id="promote_init_pass"
                      type="password"
                      className="nataj-pill-input"
                      placeholder="8 أحرف على الأقل (يغيّرها المشرف عند أول دخول)"
                      value={initialAdminPassword}
                      onChange={(e) => setInitialAdminPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="promote_init_pass_confirm">
                      تأكيد كلمة المرور المبدئية (مطلوب)
                    </label>
                    <input
                      id="promote_init_pass_confirm"
                      type="password"
                      className="nataj-pill-input"
                      placeholder="أعد إدخال كلمة المرور المبدئية"
                      value={confirmInitialPassword}
                      onChange={(e) =>
                        setConfirmInitialPassword(e.target.value)
                      }
                      required
                    />
                  </div>
                </div>
              ) : null}

              {promoteError ? (
                <p className="field-error" role="alert">
                  {promoteError}
                </p>
              ) : null}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPromoteTarget(null)}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="nataj-olive-pill"
                  disabled={grantMutation.isPending}
                >
                  {grantMutation.isPending ? 'جارٍ الترقية...' : 'تأكيد الترقية'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      <ActionConfirmModal
        isOpen={Boolean(statusTarget)}
        title={
          statusTarget?.is_active ? 'تعطيل حساب المستخدم' : 'تفعيل حساب المستخدم'
        }
        description={
          statusTarget?.is_active
            ? `هل أنت متأكد من تعطيل حساب «${statusTarget?.full_name || statusTarget?.email}»؟ لن يتمكن المستخدم من تسجيل الدخول حتى يتم تفعيل حسابه مرة أخرى.`
            : `هل تريد إعادة تفعيل حساب «${statusTarget?.full_name || statusTarget?.email}» والسماح له بتسجيل الدخول؟`
        }
        confirmLabel={
          statusTarget?.is_active ? 'نعم، تعطيل الحساب' : 'نعم، تفعيل الحساب'
        }
        danger={Boolean(statusTarget?.is_active)}
        isPending={toggleStatusMutation.isPending}
        onClose={() => setStatusTarget(null)}
        onConfirm={() => {
          if (!statusTarget) return;
          toggleStatusMutation.mutate({
            userId: statusTarget.id,
            isActive: !statusTarget.is_active,
            label: statusTarget.full_name || statusTarget.email,
          });
        }}
      />
    </section>
  );
}
