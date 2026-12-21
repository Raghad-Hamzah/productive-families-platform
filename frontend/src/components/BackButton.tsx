import { useNavigate } from 'react-router-dom';
import { ChevronLeftIcon } from './AppIcons';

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

  function handleBack() {
    if (to) {
      navigate(to);
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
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
