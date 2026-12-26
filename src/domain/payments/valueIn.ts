/** What one payment was worth in a currency: the sum the person said, else today's rate. */

import { convertBtcToOrNull } from '@/services/currency/rates.server';

export interface PaidRow {
  amount_btc: number | string;
  stated_amount: number | string | null;
  stated_currency: string | null;
}

export async function valueIn(row: PaidRow, currency: string): Promise<number> {
  const stated = row.stated_currency === currency ? Number(row.stated_amount) : null;
  return stated ?? (await convertBtcToOrNull(Number(row.amount_btc), currency)) ?? 0;
}
