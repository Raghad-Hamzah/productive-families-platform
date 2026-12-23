import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeftIcon } from './AppIcons';

type BackNavigationState = {
  backTo?: string;
  parentBackTo?: string;
} | null;

type BackButtonProps = {
  to?: string;
  fallbackTo?: string;
  label?: string;
  variant?: 'icon' | 'pill';
  className?: string;
};

export function BackButton({
  to,
  fallbackTo = '/',
  label = 'العودة',
  variant = 'icon',
  className = '',
}: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state as BackNavigationState) ?? null;

  function handleBack() {
    if (to) {
      navigate(to);
      return;
    }

    const stateBackTo =
      typeof navState?.backTo === 'string' && navState.backTo.trim()
        ? navState.backTo
        : null;

    if (stateBackTo) {
      const nextState =
        typeof navState?.parentBackTo === 'string' && navState.parentBackTo.trim()
          ? { backTo: navState.parentBackTo }
          : undefined;
      navigate(stateBackTo, nextState ? { state: nextState } : undefined);
      return;
    }

    navigate(fallbackTo);
  }

  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={handleBack}
        className={`nataj-back-pill-btn ${className}`.trim()}
      >
        <span>{label}</span>
        <ChevronLeftIcon size={20} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      title={label}
      className={`nataj-round-back-btn nataj-back-circle-btn ${className}`.trim()}
    >
      <ChevronLeftIcon size={24} />
    </button>
  );
}
