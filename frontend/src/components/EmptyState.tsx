type EmptyStateProps = {
  title?: string;
  description?: string;
};

export function EmptyState({
  title = 'لا توجد بيانات',
  description = 'لا توجد نتائج لعرضها حاليًا.',
}: EmptyStateProps) {
  return (
    <section aria-live="polite">
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  );
}
