/**
 * What a payment was, in words for one reader: the figure it was paid in when
 * it was paid in another app ("CHF 20.00", "with Twint"), else its Bitcoin in
 * the reader's own currency.
 */

import { PAYMENT_METHODS } from '@/config/payment-methods';
import { getAdminClient } from '@/lib/supabase/admin';
import { formatBtcForUser } from '@/services/currency/format-for-user.server';
import { formatCurrency } from '@/services/currency/formatting';
import type { PaymentIntent } from './types';

type Paid = Pick<
  PaymentIntent,
  'amount_btc' | 'direct_method' | 'stated_amount' | 'stated_currency'
>;

export async function paidAmountLabel(readerId: string, pi: Paid): Promise<string> {
  return pi.stated_amount && pi.stated_currency
    ? formatCurrency(Number(pi.stated_amount), pi.stated_currency)
    : formatBtcForUser(getAdminClient(), readerId, Number(pi.amount_btc));
}

/** The app it was paid in, or null when OrangeCat made the invoice. */
export function paidWith(pi: Pick<Paid, 'direct_method'>): string | null {
  return pi.direct_method ? PAYMENT_METHODS[pi.direct_method].name : null;
}
