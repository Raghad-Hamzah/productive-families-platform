import { useEffect, useRef, useState } from 'react';
import { getMe, googleAuth, type AuthMeProfile } from '../services/authService';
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
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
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
            if (window.google?.accounts) {
              window.google.accounts.id.prompt();
            } else {
              onError?.(
                'يرجى ضبط VITE_GOOGLE_CLIENT_ID لتفعيل تسجيل الدخول عبر جوجل في هذه البيئة.',
              );
            }
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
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
