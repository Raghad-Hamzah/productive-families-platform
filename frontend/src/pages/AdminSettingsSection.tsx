import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../app/useAuth';
import {
  changeAdminPassword,
  enableAdminTwoFactor,
  setupAdminTwoFactor,
  type TwoFactorSetupResponse,
} from '../services/adminService';
import { extractSubmissionError } from '../utils/formErrors';

export function AdminSettingsSection({
  onBanner,
}: {
  onBanner: (msg: string) => void;
}) {
  const { profile, refreshSession } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passError, setPassError] = useState<string | null>(null);

  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(
    null,
  );
  const [totpCode, setTotpCode] = useState('');
  const [twoFaError, setTwoFaError] = useState<string | null>(null);

  const changePassMutation = useMutation({
    mutationFn: () =>
      changeAdminPassword({
        current_admin_password: currentPassword,
        new_admin_password: newPassword,
      }),
    onSuccess: async () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassError(null);
      await refreshSession();
      onBanner('تم تغيير كلمة مرور لوحة الإدارة بنجاح.');
    },
    onError: (err) => {
      setPassError(
        extractSubmissionError(err, 'تعذر تغيير كلمة مرور لوحة الإدارة.').message,
      );
    },
  });

  const setup2faMutation = useMutation({
    mutationFn: setupAdminTwoFactor,
    onSuccess: (data) => {
      setSetupData(data);
      setTwoFaError(null);
    },
    onError: (err) => {
      setTwoFaError(
        extractSubmissionError(err, 'تعذر بدء إعداد التحقق الثنائي.').message,
      );
    },
  });

  const enable2faMutation = useMutation({
    mutationFn: () => enableAdminTwoFactor(totpCode),
    onSuccess: async () => {
      setSetupData(null);
      setTotpCode('');
      setTwoFaError(null);
      await refreshSession();
      onBanner('تم تفعيل التحقق الثنائي (2FA) بنجاح لاستعادة كلمة مرور الإدارة.');
    },
    onError: (err) => {
      setTwoFaError(
        extractSubmissionError(err, 'رمز التحقق غير صحيح، يرجى المحاولة مجددًا.').message,
      );
    },
  });

  function handleChangePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPassError(null);
    if (!currentPassword) {
      setPassError('يرجى إدخال كلمة مرور الإدارة الحالية.');
      return;
    }
    if (newPassword.length < 8) {
      setPassError('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassError('كلمتا المرور غير متطابقتين.');
      return;
    }
    changePassMutation.mutate();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
      {/* 1. Change Admin Password */}
      <section className="nataj-table-card" style={{ padding: '1.25rem' }}>
        <h2 style={{ margin: '0 0 0.35rem', color: '#2f4329', fontSize: '1.15rem' }}>
          تغيير كلمة مرور لوحة الإدارة
        </h2>
        <p style={{ margin: '0 0 1rem', color: '#5b6157', fontSize: '0.88rem' }}>
          استخدم كلمة مرور إدارية قوية ومستقلة عن كلمة مرور حسابك الشخصي.
        </p>

        {passError ? (
          <div className="form-banner-error" role="alert">
            {passError}
          </div>
        ) : null}

        <form
          className="form-stack"
          style={{ maxWidth: '480px' }}
          onSubmit={handleChangePassword}
        >
          <div className="form-field">
            <label htmlFor="admin_cur_pass">كلمة مرور الإدارة الحالية</label>
            <input
              id="admin_cur_pass"
              type="password"
              className="nataj-pill-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="admin_new_pass">كلمة مرور الإدارة الجديدة</label>
            <input
              id="admin_new_pass"
              type="password"
              className="nataj-pill-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="admin_confirm_pass">تأكيد كلمة المرور الجديدة</label>
            <input
              id="admin_confirm_pass"
              type="password"
              className="nataj-pill-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="nataj-olive-pill"
            disabled={changePassMutation.isPending}
            style={{ alignSelf: 'flex-start' }}
          >
            {changePassMutation.isPending
              ? 'جارٍ التحديث...'
              : 'حفظ كلمة مرور الإدارة الجديدة'}
          </button>
        </form>
      </section>

      {/* 2. Manage 2FA for Admin Password Recovery */}
      <section className="nataj-table-card" style={{ padding: '1.25rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '0.75rem',
          }}
        >
          <div>
            <h2 style={{ margin: '0 0 0.25rem', color: '#2f4329', fontSize: '1.15rem' }}>
              التحقق الثنائي (2FA) لاستعادة كلمة مرور الإدارة
            </h2>
            <p style={{ margin: 0, color: '#5b6157', fontSize: '0.88rem' }}>
              يُستخدم تطبيق المصادقة (Google Authenticator / Authy) لتأمين استعادة كلمة مرور الإدارة عند نسيانها.
            </p>
          </div>
          <span
            className={`nataj-camp-status-pill ${profile?.hasTwoFactorEnabled ? 'is-active' : 'is-paused'}`}
          >
            {profile?.hasTwoFactorEnabled ? 'مفعّل' : 'غير مفعّل'}
          </span>
        </div>

        {twoFaError ? (
          <div className="form-banner-error" role="alert">
            {twoFaError}
          </div>
        ) : null}

        {!setupData ? (
          <button
            type="button"
            className="nataj-olive-pill"
            disabled={setup2faMutation.isPending}
            onClick={() => setup2faMutation.mutate()}
          >
            {setup2faMutation.isPending
              ? 'جارٍ التهيئة...'
              : profile?.hasTwoFactorEnabled
                ? 'إعادة تهيئة تطبيق المصادقة (2FA)'
                : 'تفعيل تطبيق المصادقة (2FA)'}
          </button>
        ) : (
          <div className="form-stack" style={{ maxWidth: '520px' }}>
            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: '14px',
                backgroundColor: '#faf8f3',
                border: '1px solid #dfd8ca',
              }}
            >
              <strong style={{ display: 'block', marginBottom: '0.35rem' }}>
                المفتاح اليدوي لتطبيق المصادقة:
              </strong>
              <code
                dir="ltr"
                style={{
                  display: 'block',
                  padding: '0.45rem 0.65rem',
                  backgroundColor: '#ffffff',
                  borderRadius: '8px',
                  fontWeight: 800,
                  letterSpacing: '1px',
                }}
              >
                {setupData.manual_secret}
              </code>
              {setupData.provisioning_uri ? (
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(setupData.provisioning_uri)}`}
                  alt="رمز QR لتهيئة تطبيق المصادقة"
                  width={180}
                  height={180}
                  style={{ marginTop: '0.75rem', borderRadius: '10px' }}
                />
              ) : null}
            </div>

            <div className="form-field">
              <label htmlFor="settings_2fa_code">أدخل الرمز المكوّن من 6 أرقام للتأكيد</label>
              <input
                id="settings_2fa_code"
                type="text"
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                className="nataj-pill-input"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="nataj-olive-pill"
                disabled={enable2faMutation.isPending || totpCode.trim().length < 6}
                onClick={() => enable2faMutation.mutate()}
              >
                {enable2faMutation.isPending ? 'جارٍ التفعيل...' : 'تأكيد وتفعيل 2FA'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSetupData(null)}
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
