type ErrorStateProps = {
  message?: string;
  onRetry?: () => void;
};

export function ErrorState({
  message = 'حدث خطأ أثناء تحميل البيانات.',
  onRetry,
}: ErrorStateProps) {
  return (
    <section role="alert">
      <p>{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry}>
          إعادة المحاولة
        </button>
      ) : null}
    </section>
  );
}
