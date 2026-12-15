import type { ReactNode } from 'react';
import { CloseIcon, NatajBrandMark, OliveSprigIcon } from './AppIcons';

function ModalCornerBranch({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 140 140"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M132 12C102 28 74 52 46 86"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M108 24C116 40 112 58 96 66C92 48 96 34 108 24Z"
        fill="currentColor"
        fillOpacity="0.8"
      />
      <path
        d="M84 46C90 62 84 78 68 84C66 66 72 52 84 46Z"
        fill="currentColor"
        fillOpacity="0.7"
      />
      <path
        d="M92 34C76 26 60 28 48 40C64 46 80 44 92 34Z"
        fill="currentColor"
        fillOpacity="0.75"
      />
      <path
        d="M68 58C52 52 38 56 28 68C44 72 58 68 68 58Z"
        fill="currentColor"
        fillOpacity="0.65"
      />
      <circle cx="52" cy="88" r="4.5" fill="#E9DEC8" stroke="#C5C8B5" strokeWidth="1" />
      <circle cx="62" cy="96" r="4" fill="#EDE4D2" stroke="#C5C8B5" strokeWidth="1" />
    </svg>
  );
}

function BlurredHomeBackdrop() {
  return (
    <div className="nataj-auth-backdrop" aria-hidden="true">
      <div className="nataj-backdrop-page">
        <div className="nataj-backdrop-header">
          <div className="nataj-backdrop-header-right">
            <NatajBrandMark size={40} />
            <span className="nataj-backdrop-pill">الرئيسية</span>
            <span>اكتشف</span>
            <span>العروض</span>
            <span>المتاجر</span>
            <span>حسابي</span>
          </div>
        </div>

        <div className="nataj-backdrop-hero">
          <img src="/images/hero-banner.jpg" alt="" />
          <div className="nataj-backdrop-hero-fade" />
          <div className="nataj-backdrop-hero-text">
            <strong>نتاج</strong>
            <span>من ايدينا.. ليصلكم</span>
            <div className="nataj-backdrop-search">ابحث عن منتج</div>
          </div>
        </div>

        <div className="nataj-backdrop-suggestions">
          <div className="nataj-backdrop-card">
            <span>أريد هدية لشخص مميز</span>
            <img src="/images/suggestion-gift.jpg" alt="" />
          </div>
          <div className="nataj-backdrop-card">
            <span>أريد منسق قريب لحفلة الخطوبة</span>
            <img src="/images/suggestion-flowers.png" alt="" />
          </div>
          <div className="nataj-backdrop-card">
            <span>ابحث عن ورق عنب لذيذ</span>
            <img src="/images/suggestion-food.png" alt="" />
          </div>
        </div>

        <div className="nataj-backdrop-banner">
          <strong>نسق مناسبتك</strong>
          <span>قم بتنسيق كل ماتحتاجه لمناسبتك</span>
        </div>
      </div>
    </div>
  );
}

type AuthModalShellProps = {
  variant: 'login' | 'register';
  title: string;
  headingId: string;
  onDismiss: () => void;
  showBackdrop?: boolean;
  showOliveDivider?: boolean;
  children: ReactNode;
};

export function AuthModalShell({
  variant,
  title,
  headingId,
  onDismiss,
  showBackdrop = true,
  showOliveDivider = false,
  children,
}: AuthModalShellProps) {
  return (
    <div
      className={`nataj-auth-stage${showBackdrop ? '' : ' is-gate-overlay'}`}
    >
      {showBackdrop ? <BlurredHomeBackdrop /> : null}
      <div className="nataj-auth-veil" aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`nataj-auth-card is-${variant}`}
      >
        <ModalCornerBranch
          className={`nataj-modal-branch ${
            variant === 'login' ? 'top-right' : 'top-left'
          }`}
        />
        <ModalCornerBranch
          className={`nataj-modal-branch ${
            variant === 'login' ? 'bottom-left' : 'bottom-right'
          }`}
        />

        <button
          type="button"
          className={`nataj-modal-close ${
            variant === 'login' ? 'pos-left' : 'pos-right'
          }`}
          onClick={onDismiss}
          aria-label="العودة إلى الرئيسية أو المتابعة كزائر"
          title="تخطي والعودة إلى الرئيسية"
        >
          <CloseIcon size={20} />
        </button>

        <div className="nataj-auth-card-inner">
          <div className="nataj-auth-logo-wrap">
            <NatajBrandMark size={72} />
          </div>

          <h1 id={headingId} className="nataj-auth-heading">
            {title}
          </h1>

          {showOliveDivider ? (
            <div className="nataj-auth-divider" aria-hidden="true">
              <span />
              <OliveSprigIcon size={20} />
              <span />
            </div>
          ) : null}

          {children}
        </div>
      </div>
    </div>
  );
}
