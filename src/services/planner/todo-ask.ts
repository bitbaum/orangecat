/**
 * The answer to "can you do this?": Accept, or Not me.
 *
 * Accepted, the to-do stays on both lists. "Not me" takes it off the list of
 * the person who was asked; it can be accepted after all. Whoever asked is
 * told either way.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { REQUEST_STATUSES } from '@/config/tasks';
import { NotificationService } from '@/lib/services/notifications';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { refuse, type PlannerRefusal } from './result';

export type AskAnswer = 'accept' | 'decline';

async function tellAsker(
  taskId: string,
  answeredBy: string,
  askedBy: string,
  answer: AskAnswer,
  message: string | null
): Promise<void> {
  const admin = getAdminClient();
  const [{ data: task }, { data: person }] = await Promise.all([
    fromTable(admin, DATABASE_TABLES.TASKS).select('title').eq('id', taskId).maybeSingle(),
    fromTable(admin, DATABASE_TABLES.PROFILES)
      .select('username, display_name:name')
      .eq('id', answeredBy)
      .maybeSingle(),
  ]);
  const who = person as { username?: string; display_name?: string } | null;
  const name = who?.display_name || who?.username || 'Someone';
  const title = (task as { title?: string } | null)?.title ?? '';
  await new NotificationService(admin).createNotification({
    recipientUserId: askedBy,
    type: 'task_request',
    title: answer === 'accept' ? `${name} will do "${title}"` : `${name} cannot do "${title}"`,
    message,
    actionUrl: ROUTES.DASHBOARD.TASKS_VIEW(taskId),
    sourceEntityType: 'task',
    sourceEntityId: taskId,
  });
}

/** Answer what was asked of this person about one to-do. */
export async function answerAsk(
  supabase: AnySupabaseClient,
  userId: string,
  taskId: string,
  answer: AskAnswer,
  message: string | null = null
): Promise<{ ok: true; answer: AskAnswer; already: boolean } | PlannerRefusal> {
  const status = answer === 'accept' ? REQUEST_STATUSES.ACCEPTED : REQUEST_STATUSES.DECLINED;
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.TASK_REQUESTS)
    .select('id, requested_by, status')
    .eq('task_id', taskId)
    .eq('requested_user_id', userId)
    .order('created_at', { ascending: false });
  if (error) {
    return refuse('failed', 'Your answer could not be saved just now. Try again.');
  }
  const asks = (data ?? []) as Array<{ id: string; requested_by: string; status: string }>;
  if (asks.length === 0) {
    return refuse('not_found', 'Nobody asked you to do that.');
  }
  const open = asks.filter(a => a.status !== REQUEST_STATUSES.COMPLETED);
  if (open.length === 0) {
    return refuse('conflict', 'That one is already done.');
  }
  // Asked twice about the same thing is one question with one answer.
  const change = open.filter(a => a.status !== status);
  if (change.length === 0) {
    return { ok: true, answer, already: true };
  }
  const { data: saved, error: notSaved } = await fromTable(supabase, DATABASE_TABLES.TASK_REQUESTS)
    .update({ status, response_message: message, responded_by: userId })
    .in(
      'id',
      change.map(a => a.id)
    )
    .eq('requested_user_id', userId)
    .select('id');
  if (notSaved || !Array.isArray(saved) || saved.length === 0) {
    return refuse('failed', 'Your answer could not be saved just now. Try again.');
  }
  await Promise.all(
    [...new Set(change.map(a => a.requested_by))].map(asker =>
      tellAsker(taskId, userId, asker, answer, message).catch(() => undefined)
    )
  );
  return { ok: true, answer, already: false };
}
