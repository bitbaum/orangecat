import supabase from '@/lib/supabase/browser';
import { getTableName } from '@/config/entity-registry';
import { logger } from '@/utils/logger';
import type { AnySupabaseClient } from '@/lib/supabase/types';

export interface LoanGiven {
  id: string;
  /** What it was lent for: the title of the loan the offer was made on. */
  description: string | null;
  original_amount: number;
  remaining_balance: number;
  currency: string | null;
}

/** Loans this person gave. Row security lets a lender read exactly these. */
export async function getLoansGiven(userId: string): Promise<LoanGiven[]> {
  const { data, error } = await (supabase as unknown as AnySupabaseClient)
    .from(getTableName('loan'))
    .select('id, description, original_amount, remaining_balance, currency')
    .eq('lender_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    logger.error('Failed to load loans given', error, 'Loans');
    return [];
  }
  return (data ?? []) as unknown as LoanGiven[];
}
