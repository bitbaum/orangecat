/**
 * A hand-over always ends: what the job every few minutes finds that nothing
 * else will end. Reaches no model.
 *
 * `admin` is the service-role client: a sweep reads everybody's to-dos and
 * writes each row back by its own id and owner.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import {
  DELEGATE_REFUSALS,
  HAND_OVER_COLUMNS,
  tasksTable,
  tellOwner,
  type HandOverTask,
} from './hand-over';
import {
  HAND_OVER_RUN_TOO_LONG,
  HAND_OVER_STOPPED,
  HAND_OVER_UNANSWERED,
  RUN_WAIT_MS,
  TURN_LOST_MS,
  waitOf,
} from './hand-over-shape';

export interface HandOverSweep {
  stopped: number;
  unanswered: number;
  gaveUp: number;
  /** Its to-do was ticked off or removed, or its bot is gone: nothing to tell. */
  over: number;
}

/**
 * A hand-over always ends. What is asked of the job every five minutes: end
 * the turns that were lost, the questions nobody answered in time, and the
 * waits for work in Loki that went on for a day; and tell each owner once.
 */
export async function sweepHandOvers(
  admin: AnySupabaseClient,
  limit: number,
  now: Date = new Date()
): Promise<HandOverSweep> {
  const run: HandOverSweep = { stopped: 0, unanswered: 0, gaveUp: 0, over: 0 };
  const lost = new Date(now.getTime() - TURN_LOST_MS).toISOString();
  const { data: lostRows } = await tasksTable(admin)
    .select(HAND_OVER_COLUMNS)
    .eq('delegate_state', 'working')
    .lt('delegate_turn_at', lost)
    .order('delegate_turn_at', { ascending: true })
    .limit(limit);
  for (const task of (lostRows ?? []) as HandOverTask[]) {
    if (await endHandOver(admin, task, HAND_OVER_STOPPED)) {
      run.stopped += 1;
    }
  }
  const { data: waitingRows } = await tasksTable(admin)
    .select(HAND_OVER_COLUMNS)
    .in('delegate_state', ['working', 'needs_you'])
    .not('delegate_waits', 'is', null)
    // No wait is older than its hand-over, and none lasts less than a day.
    .lt('delegated_at', new Date(now.getTime() - RUN_WAIT_MS).toISOString())
    .order('delegated_at', { ascending: true })
    .limit(limit);
  for (const task of (waitingRows ?? []) as HandOverTask[]) {
    const waits = waitOf(task.delegate_waits);
    // The row is the person's own to write, so a moment far ahead can stand
    // here. It is a wait nothing ends, and it counts as over.
    const ahead = (at: string) => Date.parse(at) > now.getTime() + 2 * RUN_WAIT_MS;
    if (
      waits?.kind === 'yes' &&
      (!(Date.parse(waits.until) > now.getTime()) || ahead(waits.until))
    ) {
      run.unanswered += (await endHandOver(admin, task, HAND_OVER_UNANSWERED)) ? 1 : 0;
    } else if (
      waits?.kind === 'run' &&
      (!(Date.parse(waits.since) + RUN_WAIT_MS > now.getTime()) || ahead(waits.since))
    ) {
      run.gaveUp += (await endHandOver(admin, task, HAND_OVER_RUN_TOO_LONG)) ? 1 : 0;
    } else if (!waits) {
      // Something is stored that nothing can answer.
      run.stopped += (await endHandOver(admin, task, HAND_OVER_STOPPED)) ? 1 : 0;
    }
  }
  run.over = await clearHandOvers(admin, limit, now);
  return run;
}

/**
 * What waits in a queue and will never be taken: the to-do is ticked off or
 * removed, or the bot was deleted. Ended without a notice, since the person did
 * that themselves; what the bot had found stays. A moment is left for Undo.
 */
async function clearHandOvers(admin: AnySupabaseClient, limit: number, now: Date): Promise<number> {
  const before = new Date(now.getTime() - TURN_LOST_MS).toISOString();
  const queued = () =>
    tasksTable(admin)
      .select(HAND_OVER_COLUMNS)
      .eq('delegate_state', 'working')
      .is('delegate_turn_at', null)
      .is('delegate_waits', null)
      .lt('updated_at', before);
  const found = await Promise.all([
    queued().eq('is_completed', true).limit(limit),
    queued().eq('is_archived', true).limit(limit),
    tasksTable(admin)
      .select(HAND_OVER_COLUMNS)
      .in('delegate_state', ['working', 'needs_you'])
      .is('delegate_assistant_id', null)
      .lt('updated_at', before)
      .limit(limit),
  ]);
  const rows = new Map(
    found.flatMap(({ data }) => ((data ?? []) as HandOverTask[]).map(t => [t.id, t] as const))
  );
  let over = 0;
  for (const task of rows.values()) {
    const kept = Boolean(task.delegate_assistant_id && task.delegate_note);
    const { data } = await tasksTable(admin)
      .update({
        delegate_assistant_id: kept ? task.delegate_assistant_id : null,
        delegate_state: kept ? 'reported' : null,
        delegate_waits: null,
        delegate_next: null,
        delegate_turn_at: null,
        current_status: 'idle',
      })
      .eq('id', task.id)
      .eq('created_by', task.created_by)
      .eq('updated_at', task.updated_at)
      .select('id');
    over += Array.isArray(data) && data.length > 0 ? 1 : 0;
  }
  return over;
}

/**
 * To-dos that name a bot their owner does not have. A browser may write any id
 * on its own to-do; such a row is never taken, and left alone it would stand
 * first in line for ever, in front of everybody else's.
 */
export async function endForeignQueue(
  admin: AnySupabaseClient,
  userId: string,
  assistantId: string
): Promise<void> {
  await tasksTable(admin)
    .update({
      delegate_state: 'failed',
      delegate_note: DELEGATE_REFUSALS.bot_not_found,
      delegate_waits: null,
      delegate_next: null,
      delegate_turn_at: null,
      current_status: 'idle',
    })
    .eq('created_by', userId)
    .eq('delegate_assistant_id', assistantId)
    .in('delegate_state', ['working', 'needs_you']);
}

/** End one, and tell its owner. Whoever changes the row first tells them, so it is once. */
async function endHandOver(
  admin: AnySupabaseClient,
  task: HandOverTask,
  note: string
): Promise<boolean> {
  const { data } = await tasksTable(admin)
    .update({
      delegate_state: 'failed',
      delegate_note: note,
      delegate_waits: null,
      delegate_next: null,
      delegate_turn_at: null,
      current_status: 'idle',
    })
    .eq('id', task.id)
    .eq('created_by', task.created_by)
    .eq('delegate_state', task.delegate_state)
    .eq('updated_at', task.updated_at)
    .select('id');
  if (!Array.isArray(data) || data.length === 0) {
    return false;
  }
  if (task.delegate_assistant_id) {
    await tellOwner(admin, {
      userId: task.created_by,
      assistantId: task.delegate_assistant_id,
      taskId: task.id,
      title: task.title,
      message: note,
    });
  }
  return true;
}
