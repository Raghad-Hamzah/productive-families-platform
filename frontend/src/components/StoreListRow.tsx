import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PaymentsIcon, PinIcon, VerifiedBadgeIcon } from './AppIcons';

type StoreListRowProps = {
  name: string;
  username?: string | null;
  isVerified?: boolean;
  hasBankTransfer?: boolean;
  followersCount?: number | null;
  likesCount?: number | null;
  description?: string | null;
  logo?: string | null;
  locationText?: string;
  badge?: {
    label: string;
    className: string;
  };
  linkTo?: string;
  actions?: ReactNode;
};

export function StoreListRow({
  name,
  username,
  isVerified,
  hasBankTransfer,
  followersCount,
  likesCount,
  description,
  logo,
  locationText,
  badge,
  linkTo,
  actions,
}: StoreListRowProps) {
  const location = useLocation();
  const initial = name.trim().charAt(0) || 'ن';

  const identityContent = (
    <>
      <div className="nataj-store-row-avatar" aria-hidden="true">
        {logo ? <img src={logo} alt={name} /> : <span>{initial}</span>}
      </div>

      <div className="nataj-store-row-body">
        <div className="nataj-store-row-title-line">
          <h2>{name}</h2>
          {isVerified ? (
            <span
              className="nataj-verified-inline"
              title="متجر موثّق"
              aria-label="متجر موثّق"
            >
              <VerifiedBadgeIcon size={16} />
            </span>
          ) : null}
          {username ? (
            <span dir="ltr" className="nataj-store-handle">
              @{username.replace(/^@/, '')}
            </span>
          ) : null}
          {badge ? (
            <span className={`status-badge ${badge.className}`}>
              {badge.label}
            </span>
          ) : null}
        </div>
        {description ? (
          <p className="nataj-store-row-desc">{description}</p>
        ) : null}
        <div className="nataj-store-row-meta">
          {locationText ? (
            <span>
              <PinIcon size={15} /> {locationText}
            </span>
          ) : null}
          <span>
            <PaymentsIcon size={15} /> الدفع عند الاستلام
            {hasBankTransfer ? ' • تحويل بنكي' : ''}
          </span>
          {typeof followersCount === 'number' ? (
            <span>• {followersCount} متابع</span>
          ) : null}
          {typeof likesCount === 'number' ? (
            <span>• {likesCount} إعجاب</span>
          ) : null}
        </div>
      </div>
    </>
  );

  return (
    <article className="nataj-store-row">
      {linkTo ? (
        <Link
          to={linkTo}
          state={{ backTo: `${location.pathname}${location.search}` }}
          className="nataj-store-row-main"
        >
          {identityContent}
        </Link>
      ) : (
        <div className="nataj-store-row-main">{identityContent}</div>
      )}

      {actions ? <div className="nataj-store-row-actions">{actions}</div> : null}
    </article>
  );
}
