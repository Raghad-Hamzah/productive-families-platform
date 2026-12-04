import type { Currency } from '../types/common';

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

export function formatPrice(
  amount: string | number,
  currency: Currency,
): string {
  const amountText =
    typeof amount === 'number' ? amount.toString() : amount.trim();

  if (!PRICE_PATTERN.test(amountText)) {
    throw new Error('قيمة السعر غير صالحة');
  }

  const numericAmount = Number(amountText);

  if (!Number.isFinite(numericAmount)) {
    throw new Error('قيمة السعر غير صالحة');
  }

  const formattedAmount = new Intl.NumberFormat('ar', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numericAmount);

  return `${formattedAmount} ${currency}`;
}
