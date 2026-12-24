/**
 * A bot's question that is no longer to be answered: the to-do it was for was
 * taken back, or given to somebody else. It is closed as a no, because a yes
 * given later would still run it. One that was answered already stays as it is.
 *
 * `admin` is the service-role client: the query names the owner.
 */
import { STATUS } from '@/config/database-constants';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { keepAnswer } from '@/services/cat/kept-answer';
import type { HandOverWait } from './hand-over-shape';

export const TAKEN_BACK = 'The to-do was taken back from the bot, so this was not done.';

export async function withdrawQuestion(
  admin: AnySupabaseClient,
  userId: string,
  waits: HandOverWait | null | undefined,
  now: Date = new Date()
): Promise<void> {
  if (waits?.kind !== 'yes') {
    return;
  }
  const { data } = await fromTable(admin, DATABASE_TABLES.CAT_PENDING_ACTIONS)
    .update({
      status: STATUS.CAT_PENDING_ACTIONS.REJECTED,
      rejected_at: now.toISOString(),
      rejection_reason: TAKEN_BACK,
    })
    .eq('id', waits.action)
    .eq('user_id', userId)
    .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
    .select('id');
  if (Array.isArray(data) && data.length > 0) {
    await keepAnswer(admin, userId, waits.action, {
      answer: 'no',
      ok: true,
      sentence: TAKEN_BACK,
      url: null,
      undo: null,
    });
  }
}
