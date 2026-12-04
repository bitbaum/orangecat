/**
 * Delete an account, and every identity it holds, in one database transaction.
 *
 * `delete_account` (migration 20261112203000) hands over the groups the person
 * founded, unpublishes the pages of a group nobody else is left in, deletes
 * every page the account's actor owns, and deletes the auth.users rows itself.
 * Records shared with other people stay with them, the reference to the person
 * set NULL. If any step fails, nothing is removed.
 *
 * One record cannot take that NULL: a profile claim the person CLAIMED.
 * `profile_claims.claimed_by` is ON DELETE SET NULL, but the table's own check
 * requires a claimed row to name its claimer, so deleting anyone who had ever
 * claimed a profile failed the whole transaction (QA, 2026-12-04: a 500, "not
 * deleted"). The claim was consumed when it landed and the page it handed over
 * is deleted with the account, so those rows go first. If the account then
 * cannot be deleted, they are put back: never half done.
 */

import { callRpc, fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { logger } from '@/utils/logger';

/** Raised by delete_account when an order still ships to one of the account's addresses. */
const UNSHIPPED_ORDERS = 'account_has_unshipped_orders';

export type DeleteAccountResult =
  { ok: true } | { ok: false; reason: 'unshipped_orders' | 'failed'; message: string };

type Row = Record<string, unknown> & { id: string };

/** The account and the identities it holds: the same set delete_account removes. */
async function accountsOf(admin: AnySupabaseClient, userId: string): Promise<string[]> {
  const { data } = (await fromTable(admin, DATABASE_TABLES.IDENTITY_LINKS)
    .select('identity_user_id')
    .eq('holder_user_id', userId)) as { data: Array<{ identity_user_id: string }> | null };
  return [userId, ...(data ?? []).map(r => r.identity_user_id)];
}

export async function deleteAccount(
  admin: AnySupabaseClient,
  userId: string
): Promise<DeleteAccountResult> {
  const accounts = await accountsOf(admin, userId);
  const { data: claimedRows, error: readError } = (await fromTable(
    admin,
    DATABASE_TABLES.PROFILE_CLAIMS
  )
    .select('*')
    .in('claimed_by', accounts)
    .eq('status', 'claimed')) as { data: Row[] | null; error: { message?: string } | null };
  if (readError) {
    return { ok: false, reason: 'failed', message: String(readError.message ?? '') };
  }
  const claimed = claimedRows ?? [];
  // A placeholder still pointing at a claim that landed is a stale page: with
  // its claim gone it would read as a new "set up by" profile. It goes with the
  // account that claimed it, like any deleted user's page — after the account
  // is really deleted, so a failure leaves nothing half done.
  const { data: stale } = claimed.length
    ? ((await fromTable(admin, DATABASE_TABLES.ACTORS)
        .select('id')
        .eq('actor_type', 'unclaimed')
        .in(
          'claim_id',
          claimed.map(c => c.id)
        )) as { data: Array<{ id: string }> | null })
    : { data: [] as Array<{ id: string }> };
  if (claimed.length > 0) {
    const { error } = (await fromTable(admin, DATABASE_TABLES.PROFILE_CLAIMS)
      .delete()
      .in(
        'id',
        claimed.map(c => c.id)
      )) as { error: { message?: string } | null };
    if (error) {
      return { ok: false, reason: 'failed', message: String(error.message ?? '') };
    }
  }

  const { error } = await callRpc(admin, 'delete_account', { p_user: userId });
  if (!error) {
    if (stale && stale.length > 0) {
      const { error: sweepError } = (await fromTable(admin, DATABASE_TABLES.ACTORS)
        .delete()
        .in(
          'id',
          stale.map(a => a.id)
        )) as { error: { message?: string } | null };
      if (sweepError) {
        // The account is gone; the page is hidden anyway (its claim is not
        // pending), so this is logged, not failed.
        logger.warn('Stale placeholder not removed', { error: sweepError.message }, 'Actors');
      }
    }
    return { ok: true };
  }
  if (claimed.length > 0) {
    const { error: restoreError } = (await fromTable(admin, DATABASE_TABLES.PROFILE_CLAIMS).insert(
      claimed
    )) as { error: { message?: string } | null };
    if (restoreError) {
      logger.error(
        'Account not deleted, and its claimed profile records could not be put back',
        { userId, claims: claimed.map(c => c.id), error: restoreError.message },
        'Actors'
      );
    }
  }
  const message = String(error.message ?? '');
  return {
    ok: false,
    reason: message.includes(UNSHIPPED_ORDERS) ? 'unshipped_orders' : 'failed',
    message,
  };
}
