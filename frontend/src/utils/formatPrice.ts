import type { Currency } from '../types/common';

export function formatPrice(
  amount: string | number,
  currency: Currency,
): string {
  const numericAmount =
    typeof amount === 'number' ? amount : Number.parseFloat(amount);

  if (!Number.isFinite(numericAmount)) {
    throw new Error('قيمة السعر غير صالحة');
  }

  const formattedAmount = new Intl.NumberFormat('ar', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numericAmount);

  return `${formattedAmount} ${currency}`;
}
