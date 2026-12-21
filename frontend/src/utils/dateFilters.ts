export function matchesDateRangeFilter(
  iso: string | null | undefined,
  fromDate: string,
  toDate: string,
): boolean {
  if (!fromDate && !toDate) return true;
  if (!iso) return false;
  const datePart = iso.slice(0, 10);
  if (fromDate && datePart < fromDate) return false;
  if (toDate && datePart > toDate) return false;
  return true;
}
