/**
 * Ticking a to-do off, and taking the tick back.
 *
 * Both are one step in the database (finish_task and unfinish_task,
 * migration 20261224170000), because a tick touches four tables: the
 * completion, the to-do, its flags, and what was asked of people. Those
 * functions are closed to browsers, so they are called with the service role
 * and check for themselves that the person made the to-do or was asked to do
 * it. The next date of one that repeats is worked out here, by the one reader
 * of repeat rules.
 */
import { todayIn } from '@bitbaum/whenkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { NotificationService } from '@/lib/services/notifications';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { callRpc, fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { dueAt, duePartsOf } from './due';
import { nextDay, parseRule } from './repeat';
import { refuse, type PlannerRefusal } from './result';
import { findTodo, type FoundTodo } from './todo-read';
import type { TodoRow } from './todo-shape';
import { handZone } from './zone';

/** What can be said about one tick. */
export interface TickDetails {
  /** The day the person saw it due, so an old screen cannot tick off next week's. */
  dueDay?: string | null;
  notes?: string | null;
  minutes?: number | null;
  /** Taking back: the tick that is meant. */
  completionId?: string | null;
}

type TickOptions = TickDetails & { zone: string; now: Date };

export type TickResult =
  { ok: true; row: TodoRow; already: boolean; completionId: string | null } | PlannerRefusal;

interface TickAnswer {
  outcome?: 'done' | 'open' | 'already' | 'changed' | 'done_again' | 'not_yours' | 'not_found';
  completion_id?: string | null;
}

const FAILED = 'That could not be changed just now. Try again.';
const GONE = 'That to-do is not on your list any more.';

/** The same moment, whether it was written with +00:00 or Z. */
const instant = (value: unknown) =>
  typeof value === 'string' ? new Date(value).toISOString() : null;

/** When one that repeats is due next, on the clock of the person who made it. */
function nextDue(row: TodoRow, zone: string, now: Date): string | null {
  const rule = typeof row.repeat_rule === 'string' ? parseRule(row.repeat_rule) : null;
  if (!rule) {
    return null;
  }
  const today = todayIn(zone, now);
  const due = instant(row.due_date);
  const was = due
    ? duePartsOf(due, row.due_has_time as boolean | null, zone)
    : { day: today, time: null };
  return dueAt(nextDay(rule, was.day, today), was.time, zone);
}

/** Tell whoever made it that the person they asked has done it. Never throws. */
async function tellMaker(
  admin: AnySupabaseClient,
  row: TodoRow,
  doneBy: string,
  notes: string | null
): Promise<void> {
  const { data } = await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('username, display_name:name')
    .eq('id', doneBy)
    .maybeSingle();
  const who = data as { username?: string; display_name?: string } | null;
  await new NotificationService(admin).createNotification({
    recipientUserId: String(row.created_by),
    type: 'task_completed',
    title: `${who?.display_name || who?.username || 'Someone'} completed "${String(row.title)}"`,
    message: notes,
    actionUrl: ROUTES.DASHBOARD.TASKS_VIEW(String(row.id)),
    sourceEntityType: 'task',
    sourceEntityId: String(row.id),
  });
}

/** Tick it off. One that repeats stays open and moves to its next date. */
export async function finishTodo(
  userId: string,
  found: FoundTodo,
  opts: TickOptions
): Promise<TickResult> {
  const admin = getAdminClient();
  const id = String(found.row.id);
  // "Every Monday" is the Monday of the person who made it.
  const zone = found.mine ? opts.zone : await handZone(admin, String(found.row.created_by));
  let row = found.row;
  // Twice: it can change between reading it and ticking it off.
  for (let attempt = 0; attempt < 2; attempt++) {
    const due = instant(row.due_date);
    const shown = due ? duePartsOf(due, row.due_has_time as boolean | null, zone).day : null;
    if (row.repeat_rule && opts.dueDay && opts.dueDay !== shown) {
      return { ok: true, row, already: true, completionId: null };
    }
    const { data, error } = await callRpc(admin, 'finish_task', {
      p_task: id,
      p_by: userId,
      p_due_seen: row.due_date ?? null,
      p_next_due: nextDue(row, zone, opts.now),
      p_named: Boolean(opts.dueDay),
      p_notes: opts.notes ?? null,
      p_minutes: opts.minutes ?? null,
    });
    const answer = (data ?? {}) as TickAnswer;
    if (error) {
      logger.error('tick failed', error, 'PlannerTodos');
      return refuse('failed', FAILED);
    }
    if (answer.outcome === 'not_found') {
      return refuse('not_found', GONE);
    }
    const now = await findTodo(admin, userId, id);
    if (!now || now === 'failed') {
      return refuse('failed', FAILED);
    }
    row = now.row;
    if (answer.outcome === 'done' || answer.outcome === 'already') {
      if (answer.outcome === 'done' && !found.mine) {
        await tellMaker(admin, row, userId, opts.notes ?? null).catch(() => undefined);
      }
      return {
        ok: true,
        row,
        already: answer.outcome === 'already',
        completionId: answer.completion_id ?? null,
      };
    }
  }
  return refuse('conflict', 'It was changed at the same moment. Look at it again and tick it off.');
}

/** Take the last tick back: the to-do is as it was before it. */
export async function reopenTodo(
  userId: string,
  found: FoundTodo,
  opts: TickOptions
): Promise<TickResult> {
  const admin = getAdminClient();
  const id = String(found.row.id);
  const { data, error } = await callRpc(admin, 'unfinish_task', {
    p_task: id,
    p_by: userId,
    p_completion: opts.completionId ?? null,
  });
  if (error) {
    logger.error('taking a tick back failed', error, 'PlannerTodos');
    return refuse('failed', FAILED);
  }
  switch (((data ?? {}) as TickAnswer).outcome) {
    case 'not_found':
      return refuse('not_found', GONE);
    case 'not_yours':
      return refuse('not_yours', 'Somebody else ticked that off. They or its maker can reopen it.');
    case 'done_again':
      return refuse('conflict', 'It was ticked off again since. Take that one back first.');
  }
  const now = await findTodo(admin, userId, id);
  return now && now !== 'failed'
    ? {
        ok: true,
        row: now.row,
        already: (data as TickAnswer).outcome === 'already',
        completionId: null,
      }
    : refuse('failed', FAILED);
}
