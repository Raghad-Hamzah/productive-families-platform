import type { ReactNode } from 'react';
import { CloseIcon } from './AppIcons';

type ActionConfirmModalProps = {
  isOpen: boolean;
  title: string;
  description: string;
  icon?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  infoOnly?: boolean;
  danger?: boolean;
  isPending?: boolean;
  errorMessage?: string | null;
  onConfirm?: () => void;
  onClose: () => void;
};

export function ActionConfirmModal({
  isOpen,
  title,
  description,
  icon,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  infoOnly = false,
  danger = false,
  isPending = false,
  errorMessage = null,
  onConfirm,
  onClose,
}: ActionConfirmModalProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="nataj-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nataj-confirm-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isPending) {
          onClose();
        }
      }}
    >
      <div className="nataj-modal-card nataj-confirm-dialog">
        <div className="nataj-confirm-dialog-head">
          <div className="nataj-confirm-dialog-title-wrap">
            {icon ? <span className="nataj-confirm-icon-badge">{icon}</span> : null}
            <h2 id="nataj-confirm-modal-title" className="nataj-confirm-dialog-title">
              {title}
            </h2>
          </div>

          <button
            type="button"
            className="nataj-modal-close-btn"
            aria-label="إغلاق"
            onClick={onClose}
            disabled={isPending}
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <p className="nataj-confirm-dialog-desc">{description}</p>

        {errorMessage ? (
          <div className="form-banner-error" role="alert">
            {errorMessage}
          </div>
        ) : null}

        <div className="nataj-confirm-dialog-actions">
          {infoOnly ? (
            <button
              type="button"
              className="nataj-confirm-btn-primary"
              onClick={onClose}
            >
              {cancelLabel === 'إلغاء' ? 'حسنًا، فهمت' : cancelLabel}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="nataj-confirm-btn-cancel"
                onClick={onClose}
                disabled={isPending}
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                className={danger ? 'nataj-confirm-btn-danger' : 'nataj-confirm-btn-primary'}
                onClick={onConfirm}
                disabled={isPending}
              >
                {isPending ? 'جاري التنفيذ...' : confirmLabel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
