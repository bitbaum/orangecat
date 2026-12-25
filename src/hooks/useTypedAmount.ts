'use client';

import { useCurrencyConversion } from '@/hooks/useCurrencyConversion';
import { useUserCurrency } from '@/hooks/useUserCurrency';
import type { PayAmount } from '@/config/payment-methods';

/**
 * An amount held in BTC, as the figure the payer thinks in: CHF 20, not what 20
 * francs came to. Null while there is no amount. Without a rate it stays BTC,
 * which is what the amount field shows then too.
 */
export function useTypedAmount(amountBtc: number): PayAmount | null {
  const currency = useUserCurrency();
  const { convertFromBTC } = useCurrencyConversion();
  if (!(amountBtc > 0)) {
    return null;
  }
  const value = currency === 'BTC' ? 0 : Number(convertFromBTC(amountBtc, currency).toFixed(2));
  return value > 0 ? { value, currency } : { value: amountBtc, currency: 'BTC' };
}
