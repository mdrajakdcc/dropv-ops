/** USD money helpers. Amounts are stored as dollars (number, 2 decimals). */
export const DEFAULT_CURRENCY = 'usd';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatUsd(amount: number | null | undefined): string {
  const n = Number(amount);
  return usd.format(Number.isFinite(n) ? n : 0);
}

/** Round to cents */
export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Sales tax amount for a subtotal at a percentage rate (e.g. 8.875). */
export function salesTaxAmount(subtotal: number, ratePercent: number): number {
  const rate = Number(ratePercent) || 0;
  if (rate <= 0) return 0;
  return roundMoney((Number(subtotal) || 0) * (rate / 100));
}
