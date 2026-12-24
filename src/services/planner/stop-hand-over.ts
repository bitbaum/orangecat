/**
 * The person takes a to-do back from a bot. The bot stops: a turn that is
 * running writes nothing on the to-do any more (settleTurn looks for the bot it
 * was given to), and a question it was waiting on is withdrawn, because a yes
 * given later would still run it. What the bot already did stays.
 *
 * `admin` is the service-role client: every query names the owner.
 */
import { STATUS } from '@/config/database-constants';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { keepAnswer } from '@/services/cat/kept-answer';
import { waitOf } from './hand-over-shape';
import { refuse, type PlannerRefusal } from './result';
import { NO_SUCH_TODO, TODO_FAILED } from './todo-write';

const TAKEN_BACK = 'The to-do was taken back from the bot, so this was not done.';

export type StopResult =
  | {
      ok: true;
      /** The bot that had it; null when none was at work on it. */
      stopped: string | null;
    }
  | PlannerRefusal;

export async function stopHandOver(
  admin: AnySupabaseClient,
  userId: string,
  taskId: string,
  now: Date = new Date()
): Promise<StopResult> {
  const { data, error } = await fromTable(admin, DATABASE_TABLES.TASKS)
    .select('id, delegate_assistant_id, delegate_state, delegate_waits')
    .eq('id', taskId)
    .eq('created_by', userId)
    .maybeSingle();
  if (error) {
    return refuse('failed', TODO_FAILED);
  }
  const task = data as {
    delegate_assistant_id: string | null;
    delegate_state: string | null;
    delegate_waits: unknown;
  } | null;
  if (!task) {
    return refuse('not_found', NO_SUCH_TODO);
  }
  const bot = task.delegate_assistant_id;
  if (!bot || (task.delegate_state !== 'working' && task.delegate_state !== 'needs_you')) {
    return { ok: true, stopped: null };
  }
  const { data: ended, error: failed } = await fromTable(admin, DATABASE_TABLES.TASKS)
    .update({
      delegate_assistant_id: null,
      delegate_state: null,
      delegate_note: null,
      delegate_waits: null,
      delegate_next: null,
      delegate_turn_at: null,
      current_status: 'idle',
    })
    .eq('id', taskId)
    .eq('created_by', userId)
    .eq('delegate_assistant_id', bot)
    .in('delegate_state', ['working', 'needs_you'])
    .select('id');
  if (failed) {
    return refuse('failed', TODO_FAILED);
  }
  if (!Array.isArray(ended) || ended.length === 0) {
    // It ended by itself in the same moment.
    return { ok: true, stopped: null };
  }
  const waits = waitOf(task.delegate_waits);
  if (waits?.kind === 'yes') {
    const { data: withdrawn } = await fromTable(admin, DATABASE_TABLES.CAT_PENDING_ACTIONS)
      .update({
        status: STATUS.CAT_PENDING_ACTIONS.REJECTED,
        rejected_at: now.toISOString(),
        rejection_reason: TAKEN_BACK,
      })
      .eq('id', waits.action)
      .eq('user_id', userId)
      .eq('status', STATUS.CAT_PENDING_ACTIONS.PENDING)
      .select('id');
    if (Array.isArray(withdrawn) && withdrawn.length > 0) {
      await keepAnswer(admin, userId, waits.action, {
        answer: 'no',
        ok: true,
        sentence: TAKEN_BACK,
        url: null,
        undo: null,
      });
    }
  }
  return { ok: true, stopped: bot };
}
