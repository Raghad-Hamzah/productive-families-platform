type LoadingStateProps = {
  label?: string;
};

export function LoadingState({
  label = 'جارٍ التحميل...',
}: LoadingStateProps) {
  return (
    <div role="status" aria-live="polite">
      {label}
    </div>
  );
}
