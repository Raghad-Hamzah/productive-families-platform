export function LammaLogo({
  compact = false,
  showTagline = true,
}: {
  compact?: boolean;
  showTagline?: boolean;
}) {
  return (
    <div className={`lamma-logo-wrap${compact ? ' compact' : ''}`}>
      <span className="lamma-logo-title">
        <span>لمّة</span>
        <OliveSprigIcon size={compact ? 18 : 26} />
      </span>
      {showTagline ? (
        <span className="lamma-tagline">من أيدينا ... ليصلكم</span>
      ) : null}
    </div>
  );
}

export function OliveSprigIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 19C9.5 14.5 14 10 19 5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M9.5 14.5C7 14 5.5 12 6 9.5C8.5 9 10.5 10.5 9.5 14.5Z"
        fill="currentColor"
        opacity="0.85"
      />
      <path
        d="M13.5 10.5C11 10 9.5 8 10 5.5C12.5 5 14.5 6.5 13.5 10.5Z"
        fill="currentColor"
        opacity="0.85"
      />
      <path
        d="M14.5 12.5C15 15 17 16.5 19.5 16C20 13.5 18.5 11.5 14.5 12.5Z"
        fill="currentColor"
        opacity="0.7"
      />
    </svg>
  );
}

export function BellIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6.5 16.5H17.5L16.2 14.5V10.5C16.2 8.1 14.4 6.2 12 6.2C9.6 6.2 7.8 8.1 7.8 10.5V14.5L6.5 16.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 4.5V6.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M10 17.5C10.4 18.5 11.1 19 12 19C12.9 19 13.6 18.5 14 17.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CartIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.5 5.5H6L8.2 15H17.5L19.5 8H7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="18.2" r="1.4" fill="currentColor" />
      <circle cx="16.5" cy="18.2" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14.5 6.5L9 12L14.5 17.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function UserIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M4.5 20C5.8 16.5 8.6 15 12 15C15.4 15 18.2 16.5 19.5 20"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MailIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4 7L12 13L20 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function LockIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 11V8C8 5.8 9.8 4 12 4C14.2 4 16 5.8 16 8V11" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function EyeIcon({ off = false, size = 18 }: { off?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12C4.8 7.8 8.2 6 12 6C15.8 6 19.2 7.8 21.5 12C19.2 16.2 15.8 18 12 18C8.2 18 4.8 16.2 2.5 12Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12" r="2.75" stroke="currentColor" strokeWidth="1.8" />
      {off ? (
        <path d="M4 4L20 20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      ) : null}
    </svg>
  );
}

export function PinIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 21C15.5 16.8 18 13.4 18 10C18 6.7 15.3 4 12 4C8.7 4 6 6.7 6 10C6 13.4 8.5 16.8 12 21Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function MapIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 6L9 4L15 6L21 4V18L15 20L9 18L3 20V6Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M9 4V18M15 6V20" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function StoreIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 9L5.5 4H18.5L20 9C20 10.6 18.7 11.8 17 11.8C15.5 11.8 14.3 10.8 14 9.5C13.7 10.8 12.5 11.8 11 11.8C9.5 11.8 8.3 10.8 8 9.5C7.7 10.8 6.5 11.8 5 11.8C4.4 11.8 4 10.6 4 9Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M5.5 12V20H18.5V12" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function HomeIcon({ size = 18, filled = false }: { size?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 10.5L12 3.5L21 10.5V20H14.5V14H9.5V20H3V10.5Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SearchIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M16 16L20.5 20.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function CameraIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.5 9.5C3.5 8.4 4.4 7.5 5.5 7.5H7.8L9.2 5.5H13.5L14.5 7.5H16.5C17.6 7.5 18.5 8.4 18.5 9.5V17.5C18.5 18.6 17.6 19.5 16.5 19.5H5.5C4.4 19.5 3.5 18.6 3.5 17.5V9.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="11" cy="13.5" r="2.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M19 3.5V6.5M17.5 5H20.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function DiscoverGridIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function TagIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 12.5V5.5C4 4.7 4.7 4 5.5 4H12.5L20 11.5L12.5 19L4 12.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function CalendarHeartIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="5" y="7" width="20" height="19" rx="3" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.5 4.5V8.5M19.5 4.5V8.5M5 12H25" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M15 21.8C15 21.8 11 19.2 11 16.7C11 15.5 12 14.6 13.2 14.6C14 14.6 14.6 15 15 15.7C15.4 15 16 14.6 16.8 14.6C18 14.6 19 15.5 19 16.7C19 19.2 15 21.8 15 21.8Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M27.5 14V18M25.5 16H29.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.5 22.5V25.5M2 24H5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}