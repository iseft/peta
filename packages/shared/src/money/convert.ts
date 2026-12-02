import { currencyExponent } from './money.dto';

// `rate` is units of `to` per unit of `from` (ADR 0002). Rounds to the
// nearest minor unit of `to`.
export function convertMinor(
  amountMinor: number,
  from: string,
  to: string,
  rate: number,
): number {
  if (from === to) return amountMinor;
  const shift = currencyExponent(to) - currencyExponent(from);
  return Math.round(amountMinor * rate * 10 ** shift);
}
