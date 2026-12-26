import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  getGoogleAuthConfig,
  getMe,
  googleAuth,
  type AuthMeProfile,
} from '../services/authService';
import { extractSubmissionError } from '../utils/formErrors';
import { CloseIcon } from './AppIcons';
import { LocationFields } from './LocationFields';

type GoogleIdentityAccounts = {
  id: {
    initialize: (config: {
      client_id: string;
      callback: (response: { credential?: string }) => void;
    }) => void;
    renderButton: (
      parent: HTMLElement,
      options: {
        theme?: string;
        size?: string;
        width?: number;
        text?: string;
        locale?: string;
      },
    ) => void;
    prompt: () => void;
  };
};

declare global {
  interface Window {
    google?: {
      accounts?: GoogleIdentityAccounts;
    };
  }
}

type GoogleAuthButtonProps = {
  onSuccess: (me: AuthMeProfile) => void;
  onError?: (message: string) => void;
  disabled?: boolean;
};

export function GoogleAuthButton({
  onSuccess,
  onError,
  disabled = false,
}: GoogleAuthButtonProps) {
  const envClientId =
    (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
  const googleConfigQuery = useQuery({
    queryKey: ['auth', 'google', 'config'],
    queryFn: getGoogleAuthConfig,
    enabled: !envClientId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const clientId = envClientId || (googleConfigQuery.data?.client_id ?? '');
  const gisContainerRef = useRef<HTMLDivElement | null>(null);

  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [pendingInfo, setPendingInfo] = useState<{
    email: string;
    fullName: string;
  } | null>(null);
  const [governorateId, setGovernorateId] = useState(0);
  const [districtId, setDistrictId] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  async function submitGoogleToken(idToken: string, selectedDistrictId?: number) {
    setSubmitting(true);
    setModalError(null);
    try {
      const res = await googleAuth({
        id_token: idToken,
        ...(selectedDistrictId ? { district_id: selectedDistrictId } : {}),
      });
      if (res.requires_district) {
        setPendingToken(idToken);
        setPendingInfo({ email: res.email, fullName: res.full_name });
        setSubmitting(false);
        return;
      }
      const me = res.me ?? (await getMe());
      setPendingToken(null);
      setPendingInfo(null);
      onSuccess(me);
    } catch (err) {
      const msg = extractSubmissionError(
        err,
        'تعذر تسجيل الدخول عبر جوجل حاليًا.',
      ).message;
      if (pendingToken) {
        setModalError(msg);
      } else {
        onError?.(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!clientId || typeof window === 'undefined') return;

    function initGis() {
      const accounts = window.google?.accounts;
      if (!accounts || !gisContainerRef.current) return;
      accounts.id.initialize({
        client_id: clientId,
        callback: (resp) => {
          if (resp.credential) {
            void submitGoogleToken(resp.credential);
          }
        },
      });
      gisContainerRef.current.innerHTML = '';
      accounts.id.renderButton(gisContainerRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text: 'continue_with',
        locale: 'ar',
      });
    }

    if (window.google?.accounts) {
      initGis();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', initGis);
      return () => existing.removeEventListener('load', initGis);
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);
    return () => {
      script.onload = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  return (
    <>
      {clientId ? (
        <div
          ref={gisContainerRef}
          style={{
            display: 'flex',
            justifyContent: 'center',
            minHeight: '44px',
            opacity: disabled || submitting ? 0.6 : 1,
            pointerEvents: disabled || submitting ? 'none' : 'auto',
          }}
        />
      ) : (
        <button
          type="button"
          className="nataj-auth-google-btn"
          disabled={disabled || submitting}
          onClick={() => {
            if (window.google?.accounts && clientId) {
              window.google.accounts.id.prompt();
            } else {
              onError?.(
                'خدمة الدخول عبر جوجل قيد التفعيل في هذه البيئة، يرجى تسجيل الدخول بالبريد الإلكتروني.',
              );
            }
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 48 48"
            aria-hidden="true"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          <span>المتابعة مع جوجل</span>
        </button>
      )}

      {pendingToken && pendingInfo ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setPendingToken(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="google-district-heading"
            className="nataj-inline-modal"
            style={{ maxWidth: '460px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="google-district-heading">إكمال بيانات الموقع</h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setPendingToken(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <p style={{ margin: '0 0 0.75rem', color: '#4b5046', fontSize: '0.9rem' }}>
              مرحبًا <strong>{pendingInfo.fullName || pendingInfo.email}</strong>!
              يرجى اختيار المحافظة والمديرية لإكمال إنشاء حسابك في نتاج.
            </p>

            {modalError ? (
              <div className="form-banner-error" role="alert">
                {modalError}
              </div>
            ) : null}

            <div className="form-stack">
              <LocationFields
                governorateId={governorateId}
                districtId={districtId}
                disabled={submitting}
                onGovernorateChange={(nextGov) => {
                  setGovernorateId(nextGov);
                  setDistrictId(0);
                }}
                onDistrictChange={setDistrictId}
              />

              <button
                type="button"
                className="nataj-olive-pill"
                disabled={submitting || districtId <= 0}
                onClick={() => void submitGoogleToken(pendingToken, districtId)}
                style={{ justifyContent: 'center' }}
              >
                {submitting ? 'جارٍ إكمال التسجيل...' : 'تأكيد وإكمال الدخول'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
