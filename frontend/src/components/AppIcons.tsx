import { useState } from 'react';

const NATAJ_LOGO_HEADER_CANDIDATES = [
  '/images/nataj-logo-header.png',
  '/images/nataj-logo.png',
];

const NATAJ_LOGO_CANDIDATES = [
  '/images/nataj-logo.png',
  '/images/nataj-logo.jpg',
  '/images/nataj-logo.jpeg',
  '/images/nataj-logo.webp',
];

export function NatajBrandMark({
  size = 48,
  showWordmark = false,
  showTagline = false,
  variant = 'default',
}: {
  size?: number;
  showWordmark?: boolean;
  showTagline?: boolean;
  variant?: 'default' | 'header';
}) {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const candidates =
    variant === 'header' ? NATAJ_LOGO_HEADER_CANDIDATES : NATAJ_LOGO_CANDIDATES;
  const currentSrc = candidates[candidateIndex];

  return (
    <div className="nataj-brand-lockup">
      {currentSrc ? (
        <img
          src={currentSrc}
          alt="نتاج"
          style={{ height: `${size}px`, width: 'auto' }}
          className="nataj-brand-img"
          onError={() => {
            setCandidateIndex((prev) => prev + 1);
          }}
        />
      ) : (
        <span className="nataj-brand-fallback">نتاج</span>
      )}
      {showWordmark ? <span className="nataj-brand-wordmark">نتاج</span> : null}
      {showTagline ? (
        <span className="nataj-brand-tagline">من ايدينا.. ليصلكم</span>
      ) : null}
    </div>
  );
}

export function CloseIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 6L18 18M18 6L6 18"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ClipboardOrdersIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5.5" y="4.5" width="13" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9 4.5H15V6.5C15 7.1 14.6 7.5 14 7.5H10C9.4 7.5 9 7.1 9 6.5V4.5Z" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8.5 11H15.5M8.5 14.5H13.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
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

export function PencilIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 20H8L18.5 9.5C19.3 8.7 19.3 7.3 18.5 6.5L17.5 5.5C16.7 4.7 15.3 4.7 14.5 5.5L4 16V20Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M13 7L17 11" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function BriefcaseIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="7" width="17" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9 7V5.5C9 4.7 9.7 4 10.5 4H13.5C14.3 4 15 4.7 15 5.5V7" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 12.5H20.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function ShieldCheckIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3.5L5 6.5V11.8C5 16.2 8 19.8 12 21C16 19.8 19 16.2 19 11.8V6.5L12 3.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9 12L11.2 14.2L15.5 9.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShareIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="17.5" cy="5.5" r="2.5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="6.5" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="17.5" cy="18.5" r="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.8 10.8L15.2 6.8M8.8 13.2L15.2 17.2" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function ArrowBackIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M19 12H5M11 6L5 12L11 18"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronDownIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6.5 9.5L12 15L17.5 9.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function UploadCloudIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 18H17.5C19.4 18 21 16.4 21 14.5C21 12.7 19.6 11.2 17.8 11C17.2 7.8 14.4 5.5 11 5.5C7.4 5.5 4.5 8.4 4.5 12C4.5 12.3 4.5 12.6 4.6 12.9C3.6 13.5 3 14.6 3 15.8C3 17 3.9 18 5.2 18H7Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M12 12V19M9.5 14.5L12 12L14.5 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function UploadFileIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 3.5H7C5.9 3.5 5 4.4 5 5.5V18.5C5 19.6 5.9 20.5 7 20.5H17C18.1 20.5 19 19.6 19 18.5V8.5L14 3.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M14 3.5V8.5H19" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M12 16.5V11M9.5 13.5L12 11L14.5 13.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlusBoxIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8.5V15.5M8.5 12H15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ChatIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 6.5C4.5 5.4 5.4 4.5 6.5 4.5H17.5C18.6 4.5 19.5 5.4 19.5 6.5V14.5C19.5 15.6 18.6 16.5 17.5 16.5H9L5 20V6.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SettingsIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 3.8V5.5M12 18.5V20.2M4.9 7.9L6.4 8.8M17.6 15.2L19.1 16.1M4.9 16.1L6.4 15.2M17.6 8.8L19.1 7.9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BadgeIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="9" cy="11" r="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M6.5 16C7 14.3 11 14.3 11.5 16M14 10H18M14 14H17.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function DocumentIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 3.5H7C5.9 3.5 5 4.4 5 5.5V18.5C5 19.6 5.9 20.5 7 20.5H17C18.1 20.5 19 19.6 19 18.5V8.5L14 3.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M9 12.5H15M9 16H13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function SaveIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 4.5H16.5L19.5 7.5V18.5C19.5 19.1 19.1 19.5 18.5 19.5H5.5C4.9 19.5 4.5 19.1 4.5 18.5V5.5C4.5 4.9 4.9 4.5 5 4.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M8 4.5V9.5H15V4.5M8.5 19.5V14H15.5V19.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function FollowPersonIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="10" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 19.5C4.7 16.2 7.2 14.8 10 14.8C12.8 14.8 15.3 16.2 16.5 19.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18.5 8.5V13.5M16 11H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ShoppingBagIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 8.5H18L19 20H5L6 8.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 8.5V6.5C9 4.8 10.3 3.5 12 3.5C13.7 3.5 15 4.8 15 6.5V8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function GroupIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="8.5" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.2 19C4.2 15.8 6.4 14.5 9 14.5C11.6 14.5 13.8 15.8 14.8 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16.5" cy="9.5" r="2.4" stroke="currentColor" strokeWidth="1.7" />
      <path d="M16.5 14.8C18.5 15 20.1 16.2 21 18.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function BarChartIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="6" y="12" width="3" height="8" rx="1" stroke="currentColor" strokeWidth="1.7" />
      <rect x="10.8" y="6" width="3" height="14" rx="1" stroke="currentColor" strokeWidth="1.7" />
      <rect x="15.6" y="9.5" width="3" height="10.5" rx="1" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function TrashIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4.5 7H19.5M9.5 4.5H14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7 7L8 19.5H16L17 7" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M10.5 11V16M13.5 11V16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SupportIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 13V11C5 7.1 8.1 4 12 4C15.9 4 19 7.1 19 11V13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="3.5" y="12" width="3.5" height="5.5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="17" y="12" width="3.5" height="5.5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M18.5 17.5C18.5 19.2 16.5 20 13.5 20H12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function CheckCircleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.16" />
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 12.2L11 14.7L15.8 9.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClockIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 7.5V12.5L15 14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CalendarIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.5 3.5V7M15.5 3.5V7M4 10H20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function LogoutIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14 5H6.5C5.4 5 4.5 5.9 4.5 7V17C4.5 18.1 5.4 19 6.5 19H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M10.5 12H20M16.5 8.5L20 12L16.5 15.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AddCircleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8.2V15.8M8.2 12H15.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function TuneIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7H20M4 12H20M4 17H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="9" cy="7" r="2.1" fill="#FDF9F3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="15" cy="12" r="2.1" fill="#FDF9F3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="10.5" cy="17" r="2.1" fill="#FDF9F3" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function CheckIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5L9.5 17L19 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PersonAddIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9.5" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3 19.5C4.2 16.2 6.7 14.8 9.5 14.8C12.3 14.8 14.8 16.2 16 19.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18.5 8.5V13.5M16 11H21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function EnvelopeInvitationIllustration({ size = 160 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.72)}
      viewBox="0 0 220 160"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="110" cy="144" rx="56" ry="6" fill="#E6DFD2" />
      <path
        d="M52 62L110 24L168 62V128C168 133.523 163.523 138 158 138H62C56.4772 138 52 133.523 52 128V62Z"
        fill="#7E9371"
      />
      <rect
        x="72"
        y="40"
        width="76"
        height="68"
        rx="8"
        fill="#FDF9F3"
        stroke="#DFD8CA"
        strokeWidth="1.5"
      />
      <path
        d="M110 66V50M110 58C105 58 102 54 104 51C107 52 110 55 110 58ZM110 56C115 56 118 52 116 49C113 50 110 53 110 56Z"
        stroke="#55674D"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="88" y="73" width="44" height="3.5" rx="1.75" fill="#DFD8CA" />
      <path
        d="M52 62L110 104L168 62V128C168 133.523 163.523 138 158 138H62C56.4772 138 52 133.523 52 128V62Z"
        fill="#9CAF8E"
      />
      <path d="M52 128L96 92M168 128L124 92" stroke="#7D9270" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="110" cy="102" r="16" fill="#FAF5EE" stroke="#8EA382" strokeWidth="1.5" />
      <path
        d="M110 111V94M110 103C104 103 101 98 103 94C107 95 110 99 110 103ZM110 101C116 101 119 96 117 92C113 93 110 97 110 101Z"
        stroke="#55674D"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StoreApprovedIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 9L5.5 4H17.5L19 9C19 10.4 17.8 11.4 16.3 11.4C15 11.4 13.9 10.5 13.6 9.3C13.3 10.5 12.2 11.4 10.8 11.4C9.5 11.4 8.4 10.5 8.1 9.3C7.8 10.5 6.7 11.4 5.3 11.4C4.5 11.4 4 10.4 4 9Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M5.5 11.5V19H12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="17.2" cy="16.8" r="4.2" fill="#465F48" />
      <path
        d="M15.4 16.8L16.7 18.1L19.1 15.6"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HeartIcon({
  size = 20,
  filled = false,
}: {
  size?: number;
  filled?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 20.5C12 20.5 4 15.4 4 9.5C4 6.7 6.2 4.5 8.8 4.5C10.3 4.5 11.4 5.2 12 6.2C12.6 5.2 13.7 4.5 15.2 4.5C17.8 4.5 20 6.7 20 9.5C20 15.4 12 20.5 12 20.5Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlagIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5.5 4V20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M5.5 5H17.5L15.2 9L17.5 13H5.5V5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArchiveIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="4" rx="1.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M5 8.5V18.5C5 19.3 5.7 20 6.5 20H17.5C18.3 20 19 19.3 19 18.5V8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M10 12.5H14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function PackageIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.5L19.5 7.5V16.5L12 20.5L4.5 16.5V7.5L12 3.5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M12 12V20.5M12 12L19.5 7.5M12 12L4.5 7.5M8.2 5.5L15.8 9.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9.5 6.5L15 12L9.5 17.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function VerifiedBadgeIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="currentColor" />
      <path
        d="M8.5 12.3L10.9 14.7L15.8 9.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PaymentsIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="6" width="17" height="12" rx="2.2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.7" />
      <path d="M6.5 9.5V14.5M17.5 9.5V14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function MegaphoneIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4.5 10.5V13.5C4.5 14.1 4.9 14.5 5.5 14.5H8L16.5 18.5V5.5L8 9.5H5.5C4.9 9.5 4.5 9.9 4.5 10.5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.5 14.5L9.8 19" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M19.5 9.5C20.2 10.5 20.5 11.2 20.5 12C20.5 12.8 20.2 13.5 19.5 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function PercentBadgeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="9" r="2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="15" cy="15" r="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M16.5 7.5L7.5 16.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function BlockUserIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6.5 6.5L17.5 17.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
