/**
 * Handing a task over: one of the person's own bots is given the task, works
 * on it with the hands its owner allowed, and reports back on the task.
 *
 * It runs as a routine runs (services/companions/routines.ts): as the owner,
 * on the owner's own AI key when they have one, else on the free daily
 * allowance any chat with the bot uses, in the bot's own thread,
 * where the whole answer and every step it took can be read. The task keeps
 * who has it, how that stands, and the first lines of what came back.
 *
 * A robot is the same handover with different hands: once Loki runs
 * machines, a robot is an assignee here like a bot is, and nothing on the
 * task changes shape.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { sendAiMessage } from '@/services/ai/sendMessage';
import { ensureThread } from '@/services/companions/routines';
import { logger } from '@/utils/logger';

const LOG = 'PlannerDelegate';
export const DELEGATE_NOTE_MAX = 600;

export type DelegateRefusal = 'task_not_found' | 'bot_not_found' | 'already_working';

/** What the person is told when a handover cannot start. */
export const DELEGATE_REFUSALS: Record<DelegateRefusal, string> = {
  task_not_found: 'That task is not on your list any more.',
  bot_not_found: 'That bot is not one of yours.',
  already_working: 'That bot is already working on this task.',
};

/** The task's note when the free daily allowance ran out before the bot's turn. */
export const DELEGATE_ALLOWANCE_USED =
  'Today’s free AI allowance is used up, so it could not work on it yet. Send it again tomorrow, or add your own AI key under Settings → AI.';

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  is_completed: boolean;
  delegate_assistant_id: string | null;
  delegate_state: string | null;
}

/** What the bot is asked. Pure. */
export function delegatePrompt(task: Pick<TaskRow, 'id' | 'title' | 'description' | 'due_date'>) {
  return [
    `I am handing you this task from my to-do list: "${task.title}".`,
    task.description ? `Details: ${task.description}` : null,
    task.due_date ? `It is due ${task.due_date.slice(0, 10)}.` : null,
    'Do as much of it as you can now with what you are allowed to use. Then tell me, briefly: what you did, what the result is, and exactly what is left for me to do. If you cannot do any of it, say what you would need.',
    `[task_id: ${task.id}]`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** The first lines of a reply, as the task shows them. Pure. */
export function delegateNote(reply: string): string {
  const flat = reply.replace(/\s+/g, ' ').trim();
  return flat.length > DELEGATE_NOTE_MAX ? `${flat.slice(0, DELEGATE_NOTE_MAX - 1)}…` : flat;
}

export interface DelegationStarted {
  ok: true;
  task: TaskRow;
  botTitle: string;
  conversationId: string;
}

/**
 * Check the handover can happen and mark the task as with the bot. `admin`
 * is the service-role client: every read names the owner.
 */
export async function startDelegation(
  admin: AnySupabaseClient,
  userId: string,
  taskId: string,
  assistantId: string,
  now: Date = new Date()
): Promise<DelegationStarted | { ok: false; refusal: DelegateRefusal }> {
  const { data: taskData } = await fromTable(admin, DATABASE_TABLES.TASKS)
    .select('id, title, description, due_date, is_completed, delegate_assistant_id, delegate_state')
    .eq('id', taskId)
    .eq('created_by', userId)
    .maybeSingle();
  const task = taskData as unknown as TaskRow | null;
  if (!task || task.is_completed) {
    return { ok: false, refusal: 'task_not_found' };
  }
  if (task.delegate_state === 'working' && task.delegate_assistant_id === assistantId) {
    return { ok: false, refusal: 'already_working' };
  }
  const { data: bot } = await fromTable(admin, DATABASE_TABLES.AI_ASSISTANTS)
    .select('id, title')
    .eq('id', assistantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!bot) {
    return { ok: false, refusal: 'bot_not_found' };
  }
  // No own AI key is not a refusal any more (owner, 2026-11-19: sending a
  // task to his own bot must reach it). The turn runs like any chat with the
  // bot: on the person's own key when they have one, otherwise on the free
  // daily allowance, whose cap sendAiMessage enforces (RATE_LIMITED).
  const conversationId = await ensureThread(admin, {
    conversation_id: null,
    assistant_id: assistantId,
    user_id: userId,
  });
  await fromTable(admin, DATABASE_TABLES.TASKS)
    .update({
      delegate_assistant_id: assistantId,
      delegate_state: 'working',
      delegate_note: null,
      delegate_conversation_id: conversationId,
      delegated_at: now.toISOString(),
      current_status: 'in_progress',
    })
    .eq('id', taskId)
    .eq('created_by', userId);
  return {
    ok: true,
    task,
    botTitle: String((bot as { title?: string }).title ?? 'Your bot'),
    conversationId,
  };
}

/**
 * The bot's turn on the task, and what it reported written back. Never
 * throws: it runs after the request has answered, with nobody to catch it.
 */
export async function runDelegation(
  admin: AnySupabaseClient,
  userId: string,
  assistantId: string,
  started: DelegationStarted,
  send: typeof sendAiMessage = sendAiMessage
): Promise<'reported' | 'failed'> {
  let state: 'reported' | 'failed' = 'failed';
  let note = 'It could not be run just now. Hand it over again in a moment.';
  try {
    const sent = await send(
      admin as SupabaseClient,
      userId,
      assistantId,
      started.conversationId,
      delegatePrompt(started.task)
    );
    if ('code' in sent) {
      logger.warn('delegated task turn failed', { taskId: started.task.id, code: sent.code }, LOG);
      if (sent.code === 'RATE_LIMITED') {
        note = DELEGATE_ALLOWANCE_USED;
      }
    } else {
      state = 'reported';
      note =
        delegateNote(String(sent.assistantMessage.content ?? '')) || 'It answered with nothing.';
    }
  } catch (error) {
    logger.error('delegated task failed', { taskId: started.task.id, error }, LOG);
  }
  try {
    await fromTable(admin, DATABASE_TABLES.TASKS)
      .update({ delegate_state: state, delegate_note: note, current_status: 'idle' })
      .eq('id', started.task.id)
      .eq('created_by', userId)
      // If it was handed to someone else meanwhile, that handover stands.
      .eq('delegate_assistant_id', assistantId);
    await new NotificationService(admin).createNotification({
      recipientUserId: userId,
      type: 'system',
      title: `${started.botTitle} · ${started.task.title}`,
      message: note.length > 160 ? `${note.slice(0, 159)}…` : note,
      actionUrl: ROUTES.AI_ASSISTANTS.TALK_WITH(assistantId),
      metadata: { kind: 'task_delegated', assistantId, taskId: started.task.id },
    });
  } catch (error) {
    logger.error('delegated task result not recorded', { taskId: started.task.id, error }, LOG);
  }
  return state;
}
