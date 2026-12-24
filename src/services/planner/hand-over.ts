/**
 * What happens to a hand-over between a bot's turns: it is queued, it waits
 * for a yes or for work in Loki, it goes on, it ends.
 *
 * Nothing in here reaches a model, so the job that runs every five minutes and
 * the page that shows the list may both use it. The turn itself is
 * delegate.ts.
 *
 * `admin` is the service-role client throughout: every query names the owner,
 * or is a sweep over everybody's tasks that writes each row back by its own id
 * and owner.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { ensureThread } from '@/services/companions/thread';
import { logger } from '@/utils/logger';
import { turnLost, waitOf, type DelegateState, type HandOverWait } from './hand-over-shape';
import { withdrawQuestion } from './withdraw-question';

const LOG = 'PlannerHandOver';
export const DELEGATE_NOTE_MAX = 600;

export type DelegateRefusal =
  'task_not_found' | 'bot_not_found' | 'already_working' | 'waits_for_you';

/** What the person is told when a handover cannot start. */
export const DELEGATE_REFUSALS: Record<DelegateRefusal, string> = {
  task_not_found: 'That task is not on your list any more.',
  bot_not_found: 'That bot is not one of yours.',
  already_working: 'That bot is already working on this task.',
  waits_for_you: 'That bot is waiting for your answer on this task.',
};

export interface HandOverTask {
  id: string;
  created_by: string;
  title: string;
  description: string | null;
  due_date: string | null;
  is_completed: boolean;
  is_archived: boolean;
  words_from: string | null;
  delegate_assistant_id: string | null;
  delegate_state: string | null;
  delegate_note: string | null;
  delegate_conversation_id: string | null;
  delegate_turns: number;
  delegate_turn_at: string | null;
  delegate_waits: unknown;
  delegate_next: string | null;
  updated_at: string | null;
}

export const HAND_OVER_COLUMNS =
  'id, created_by, title, description, due_date, is_completed, is_archived, words_from, ' +
  'delegate_assistant_id, delegate_state, delegate_note, delegate_conversation_id, ' +
  'delegate_turns, delegate_turn_at, delegate_waits, delegate_next, updated_at';

export const tasksTable = (admin: AnySupabaseClient) => fromTable(admin, DATABASE_TABLES.TASKS);

/** The first lines of a reply, as the task shows them. Pure. */
export function delegateNote(reply: string): string {
  const flat = reply.replace(/\s+/g, ' ').trim();
  return flat.length > DELEGATE_NOTE_MAX ? `${flat.slice(0, DELEGATE_NOTE_MAX - 1)}…` : flat;
}

/** The person's own bot by that id, or null. Asked again on every turn: a browser may write any id on its own task. */
export async function ownBot(
  admin: AnySupabaseClient,
  userId: string,
  assistantId: string
): Promise<{ id: string; title: string } | null> {
  const { data, error } = await fromTable(admin, DATABASE_TABLES.AI_ASSISTANTS)
    .select('id, title')
    .eq('id', assistantId)
    .eq('user_id', userId)
    .maybeSingle();
  // Not read is not "not theirs": a queue is ended on that word.
  if (error) {
    throw error;
  }
  const bot = data as { id: string; title: string | null } | null;
  return bot ? { id: bot.id, title: bot.title || 'Your bot' } : null;
}

export interface DelegationStarted {
  ok: true;
  taskId: string;
  title: string;
  botTitle: string;
  conversationId: string;
}

/**
 * Check the handover can happen and put the task in the bot's queue. One that
 * was lost on the way counts as stopped, so it can be handed over again at once.
 */
export async function startDelegation(
  admin: AnySupabaseClient,
  userId: string,
  taskId: string,
  assistantId: string,
  now: Date = new Date()
): Promise<DelegationStarted | { ok: false; refusal: DelegateRefusal }> {
  // Written only on the row as it was read. When something else changed it in
  // between, another tap or the bot taking its turn, it is looked at once more.
  return (
    (await tryDelegation(admin, userId, taskId, assistantId, now)) ??
    (await tryDelegation(admin, userId, taskId, assistantId, now)) ?? {
      ok: false,
      refusal: 'already_working',
    }
  );
}

/** One try; null when the row changed under it. */
async function tryDelegation(
  admin: AnySupabaseClient,
  userId: string,
  taskId: string,
  assistantId: string,
  now: Date
): Promise<DelegationStarted | { ok: false; refusal: DelegateRefusal } | null> {
  const { data } = await tasksTable(admin)
    .select(HAND_OVER_COLUMNS)
    .eq('id', taskId)
    .eq('created_by', userId)
    .maybeSingle();
  const task = data as HandOverTask | null;
  if (!task || task.is_completed || task.is_archived) {
    return { ok: false, refusal: 'task_not_found' };
  }
  const waits = waitOf(task.delegate_waits);
  if (task.delegate_assistant_id === assistantId) {
    if (task.delegate_state === 'working' && !turnLost(task.delegate_turn_at, now)) {
      return { ok: false, refusal: 'already_working' };
    }
    if (
      task.delegate_state === 'needs_you' &&
      waits?.kind === 'yes' &&
      Date.parse(waits.until) > now.getTime()
    ) {
      return { ok: false, refusal: 'waits_for_you' };
    }
  }
  const bot = await ownBot(admin, userId, assistantId);
  if (!bot) {
    return { ok: false, refusal: 'bot_not_found' };
  }
  // No own AI key is not a refusal (owner, 2026-11-19: sending a task to his
  // own bot must reach it). The turn runs like any chat with the bot: on the
  // person's own key when they have one, otherwise on the free daily
  // allowance, whose cap sendAiMessage enforces (RATE_LIMITED).
  const conversationId = await ensureThread(admin, {
    conversation_id: null,
    assistant_id: assistantId,
    user_id: userId,
  });
  const { data: queued, error } = await tasksTable(admin)
    .update({
      delegate_assistant_id: assistantId,
      delegate_state: 'working',
      delegate_note: null,
      delegate_conversation_id: conversationId,
      delegated_at: now.toISOString(),
      delegate_turns: 0,
      delegate_turn_at: null,
      delegate_waits: null,
      delegate_next: null,
      current_status: 'in_progress',
    })
    .eq('id', taskId)
    .eq('created_by', userId)
    .eq('updated_at', task.updated_at)
    .select('id');
  if (error) {
    throw error;
  }
  if (!Array.isArray(queued) || queued.length === 0) {
    return null;
  }
  // What the bot before asked about this is not asked any more.
  await withdrawQuestion(admin, userId, waits, now);
  return { ok: true, taskId, title: task.title, botTitle: bot.title, conversationId };
}

/**
 * The next task of this bot's queue, marked as running, or null when there is
 * none or one is running already. Oldest first; one that waits for a yes or
 * for Loki does not hold up the others.
 */
export async function claimNextTask(
  admin: AnySupabaseClient,
  userId: string,
  assistantId: string,
  now: Date = new Date()
): Promise<HandOverTask | null> {
  const queue = () =>
    tasksTable(admin)
      .select(HAND_OVER_COLUMNS)
      .eq('created_by', userId)
      .eq('delegate_assistant_id', assistantId)
      .eq('delegate_state', 'working');
  const { data: running } = await queue().not('delegate_turn_at', 'is', null).limit(1);
  if ((running as HandOverTask[] | null)?.length) {
    return null;
  }
  const { data } = await queue()
    .is('delegate_turn_at', null)
    .is('delegate_waits', null)
    .eq('is_completed', false)
    .eq('is_archived', false)
    .order('delegated_at', { ascending: true })
    .limit(1);
  const task = (data as HandOverTask[] | null)?.[0];
  if (!task) {
    return null;
  }
  // Two requests can both get this far. The row is taken by whoever changes it
  // first, and the index tasks_one_turn_per_bot refuses a second task.
  const { data: claimed, error } = await tasksTable(admin)
    .update({ delegate_turn_at: now.toISOString(), delegate_turns: (task.delegate_turns ?? 0) + 1 })
    .eq('id', task.id)
    .eq('created_by', userId)
    .eq('delegate_assistant_id', assistantId)
    .eq('delegate_state', 'working')
    .is('delegate_turn_at', null)
    .is('delegate_waits', null)
    .select(HAND_OVER_COLUMNS)
    .maybeSingle();
  return error ? null : ((claimed as HandOverTask | null) ?? null);
}

/** How a turn left the task. */
export interface HandOverOutcome {
  state: DelegateState;
  note: string;
  waits?: HandOverWait | null;
  next?: string | null;
}

/**
 * Write a turn's outcome on the task it was for. False when that hand-over is
 * over: the task was given to someone else, or counted as stopped, meanwhile.
 */
export async function settleTurn(
  admin: AnySupabaseClient,
  task: HandOverTask,
  outcome: HandOverOutcome
): Promise<boolean> {
  const { data } = await tasksTable(admin)
    .update({
      delegate_state: outcome.state,
      delegate_note: delegateNote(outcome.note),
      delegate_waits: outcome.waits ?? null,
      delegate_next: outcome.next ?? null,
      delegate_turn_at: null,
      current_status:
        outcome.state === 'working'
          ? 'in_progress'
          : outcome.state === 'needs_you'
            ? 'needs_attention'
            : 'idle',
    })
    .eq('id', task.id)
    .eq('created_by', task.created_by)
    .eq('delegate_assistant_id', task.delegate_assistant_id)
    .eq('delegate_turn_at', task.delegate_turn_at)
    .select('id');
  return Array.isArray(data) && data.length > 0;
}

/** Is this turn's work still wanted: not taken back, ticked off or counted as lost? Not known is no. */
export async function turnStands(admin: AnySupabaseClient, task: HandOverTask): Promise<boolean> {
  const { data } = await tasksTable(admin)
    .select('id')
    .eq('id', task.id)
    .eq('created_by', task.created_by)
    .eq('delegate_assistant_id', task.delegate_assistant_id)
    .eq('delegate_turn_at', task.delegate_turn_at)
    .eq('is_completed', false)
    .eq('is_archived', false)
    .maybeSingle();
  return Boolean(data);
}

/** Tell the owner, with the way to the bot's chat. Never throws. */
export async function tellOwner(
  admin: AnySupabaseClient,
  notice: {
    userId: string;
    assistantId: string;
    taskId: string;
    title: string;
    message: string;
  }
): Promise<void> {
  try {
    await new NotificationService(admin).createNotification({
      recipientUserId: notice.userId,
      type: 'system',
      title: notice.title,
      message: notice.message.length > 160 ? `${notice.message.slice(0, 159)}…` : notice.message,
      actionUrl: ROUTES.AI_ASSISTANTS.TALK_WITH(notice.assistantId),
      metadata: {
        kind: 'task_delegated',
        assistantId: notice.assistantId,
        taskId: notice.taskId,
      },
    });
  } catch (error) {
    logger.error('hand-over notice not sent', { taskId: notice.taskId, error }, LOG);
  }
}
