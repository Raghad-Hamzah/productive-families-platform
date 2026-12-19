import { useNavigate } from 'react-router-dom';
import { ArrowBackIcon } from './AppIcons';

type BackButtonProps = {
  fallbackTo?: string;
  label?: string;
  variant?: 'icon' | 'pill';
  className?: string;
};

export function BackButton({
  fallbackTo = '/',
  label = 'العودة',
  variant = 'icon',
  className = '',
}: BackButtonProps) {
  const navigate = useNavigate();

  function handleBack() {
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
        <ArrowBackIcon size={20} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      title={label}
      className={`nataj-back-circle-btn ${className}`.trim()}
    >
      <ArrowBackIcon size={22} />
    </button>
  );
}
