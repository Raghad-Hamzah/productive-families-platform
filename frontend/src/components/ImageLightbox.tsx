import { useEffect, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from './AppIcons';

export type LightboxImageItem = {
  url: string;
  alt: string;
  filename?: string;
};

type ImageLightboxProps = {
  open: boolean;
  images: LightboxImageItem[];
  currentIndex: number;
  onChangeIndex?: (nextIndex: number) => void;
  onClose: () => void;
  ariaLabel?: string;
};

function buildSafeFilename(item: LightboxImageItem): string {
  if (item.filename && item.filename.trim()) {
    return item.filename.trim();
  }
  const cleanAlt = item.alt
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const urlExtMatch = item.url.split('?')[0].match(/\.(jpg|jpeg|png|webp|gif)$/i);
  const ext = urlExtMatch ? urlExtMatch[1].toLowerCase() : 'jpg';
  return `${cleanAlt || 'nataj-image'}.${ext}`;
}

export function ImageLightbox({
  open,
  images,
  currentIndex,
  onChangeIndex,
  onClose,
  ariaLabel = 'عرض الصورة مكبرة',
}: ImageLightboxProps) {
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowRight' && images.length > 1 && onChangeIndex) {
        onChangeIndex((currentIndex - 1 + images.length) % images.length);
      } else if (event.key === 'ArrowLeft' && images.length > 1 && onChangeIndex) {
        onChangeIndex((currentIndex + 1) % images.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, images.length, currentIndex, onChangeIndex, onClose]);

  if (!open || images.length === 0) return null;

  const safeIndex = Math.min(Math.max(currentIndex, 0), images.length - 1);
  const active = images[safeIndex];
  if (!active) return null;

  async function handleDownloadImage() {
    if (!active || downloading) return;
    setDownloading(true);
    const filename = buildSafeFilename(active);

    try {
      const response = await fetch(active.url, { mode: 'cors' });
      if (!response.ok) {
        throw new Error('download_failed');
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      // بديل تلقائي عند قيود CORS: فتح الصورة في تبويب جديد
      window.open(active.url, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className="nataj-lightbox-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        style={{
          position: 'fixed',
          top: '1rem',
          left: '1rem',
          right: '1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          zIndex: 10,
          pointerEvents: 'none',
        }}
      >
        <button
          type="button"
          aria-label="إغلاق عرض الصورة"
          className="nataj-lightbox-close-btn"
          style={{ position: 'static', pointerEvents: 'auto' }}
          onClick={onClose}
        >
          <CloseIcon size={22} />
        </button>

        <button
          type="button"
          aria-label="تنزيل الصورة"
          disabled={downloading}
          onClick={() => void handleDownloadImage()}
          style={{
            pointerEvents: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.55rem 1.05rem',
            borderRadius: '9999px',
            border: '1px solid rgba(255,255,255,0.45)',
            backgroundColor: 'rgba(46, 83, 57, 0.92)',
            color: '#ffffff',
            fontFamily: 'inherit',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: downloading ? 'wait' : 'pointer',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.32)',
          }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{downloading ? 'جارٍ التنزيل...' : 'تنزيل الصورة'}</span>
        </button>
      </div>

      {images.length > 1 && onChangeIndex ? (
        <button
          type="button"
          aria-label="الصورة السابقة"
          className="nataj-gallery-nav-btn is-prev"
          onClick={() =>
            onChangeIndex((safeIndex - 1 + images.length) % images.length)
          }
        >
          <ChevronRightIcon size={24} />
        </button>
      ) : null}

      <div className="nataj-lightbox-content">
        <img
          src={active.url}
          alt={active.alt}
          className="nataj-lightbox-img"
        />
        {images.length > 1 ? (
          <span className="nataj-lightbox-counter">
            {safeIndex + 1} / {images.length}
          </span>
        ) : null}
      </div>

      {images.length > 1 && onChangeIndex ? (
        <button
          type="button"
          aria-label="الصورة التالية"
          className="nataj-gallery-nav-btn is-next"
          onClick={() => onChangeIndex((safeIndex + 1) % images.length)}
        >
          <ChevronLeftIcon size={24} />
        </button>
      ) : null}
    </div>
  );
}
