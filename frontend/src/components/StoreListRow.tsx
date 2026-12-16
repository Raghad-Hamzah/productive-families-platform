import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PinIcon } from './AppIcons';

type StoreListRowProps = {
  name: string;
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
  description,
  logo,
  locationText,
  badge,
  linkTo,
  actions,
}: StoreListRowProps) {
  const initial = name.trim().charAt(0) || 'ن';

  const identityContent = (
    <>
      <div className="nataj-store-row-avatar" aria-hidden="true">
        {logo ? <img src={logo} alt={name} /> : <span>{initial}</span>}
      </div>

      <div className="nataj-store-row-body">
        <div className="nataj-store-row-title-line">
          <h2>{name}</h2>
          {badge ? (
            <span className={`status-badge ${badge.className}`}>
              {badge.label}
            </span>
          ) : null}
        </div>
        {description ? (
          <p className="nataj-store-row-desc">{description}</p>
        ) : null}
        {locationText ? (
          <div className="nataj-store-row-meta">
            <PinIcon size={15} />
            <span>{locationText}</span>
          </div>
        ) : null}
      </div>
    </>
  );

  return (
    <article className="nataj-store-row">
      {linkTo ? (
        <Link to={linkTo} className="nataj-store-row-main">
          {identityContent}
        </Link>
      ) : (
        <div className="nataj-store-row-main">{identityContent}</div>
      )}

      {actions ? <div className="nataj-store-row-actions">{actions}</div> : null}
    </article>
  );
}
