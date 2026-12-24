/**
 * Loki says how its work stands: the return road of a task sent there.
 *
 * Until now OrangeCat only knew by asking. Here Loki tells it when a run
 * starts, needs the person, or ends: the to-do shows it, a bot that waited
 * for the run gets its next turn, and the person is told once per run and state.
 *
 * Nobody is signed in: the signature on the call is the authorization, so
 * every query names the person behind the actor. A `ref` that points at
 * somebody else's to-do finds nothing.
 */
import { z } from 'zod';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { userOfActor } from '@/domain/actors';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { runEnded } from '@/services/planner/hand-over';
import {
  isFinalRun,
  LOKI_RUN_STATES,
  lokiOwnUrl,
  lokiRunOf,
  lokiRunWords,
  type LokiRunState,
} from '@/services/planner/hand-over-shape';
import { todoOfRef } from './todo-ref';

const NOTICE_MAX = 300;

export const runUpdateSchema = z.object({
  actorId: z.string().guid(),
  issuedAt: z.string(),
  runId: z.string().trim().min(1).max(200),
  state: z.enum(LOKI_RUN_STATES),
  project: z.object({ id: z.string().max(200), name: z.string().trim().min(1).max(200) }),
  task: z.string().max(500),
  summary: z.string().max(4000).nullable(),
  url: z.string().max(2000),
  ref: z.string().max(100).nullable(),
});

export type RunUpdate = z.infer<typeof runUpdateSchema>;

export type RunUpdateResult =
  | { ok: false; code: 'unknown_actor' }
  /** `bots`: this person's bots that have a turn to take now. */
  | { ok: true; duplicate: boolean; userId: string; bots: string[] };

const updates = (admin: AnySupabaseClient) => fromTable(admin, DATABASE_TABLES.LOKI_RUN_UPDATES);

export async function receiveRunUpdate(
  admin: AnySupabaseClient,
  update: RunUpdate
): Promise<RunUpdateResult> {
  const userId = await userOfActor(admin, update.actorId);
  if (!userId) {
    return { ok: false, code: 'unknown_actor' };
  }
  const nothingNew = { ok: true, duplicate: true, userId, bots: [] } as const;

  // An ended run stays ended: a late "working" must not reopen it.
  const { data: told, error: unread } = await updates(admin)
    .select('state')
    .eq('user_id', userId)
    .eq('run_id', update.runId);
  if (unread) {
    throw unread;
  }
  const states = ((told ?? []) as Array<{ state: LokiRunState }>).map(row => row.state);
  if (states.includes(update.state) || states.some(isFinalRun)) {
    return nothingNew;
  }

  const url = lokiOwnUrl(update.url);
  const { error } = await updates(admin).insert({
    user_id: userId,
    run_id: update.runId,
    state: update.state,
    project: update.project.name,
    task: update.task,
    summary: update.summary,
    url,
    ref: update.ref,
    issued_at: new Date(update.issuedAt).toISOString(),
  });
  if (error) {
    // The same message twice at one moment: the other one is telling it.
    if (error.code === '23505') {
      return nothingNew;
    }
    throw error;
  }

  try {
    const onTodo = await showOnTodo(admin, userId, update, url);
    const bots = isFinalRun(update.state)
      ? await runEnded(admin, userId, { runId: update.runId, line: lineForBot(update) })
      : [];
    await tellPerson(admin, userId, update, onTodo ? ROUTES.DASHBOARD.TASKS : url);
    return { ok: true, duplicate: false, userId, bots };
  } catch (failed) {
    // Not told after all: forget it, so that Loki's next try does the whole of it.
    await updates(admin)
      .delete()
      .eq('user_id', userId)
      .eq('run_id', update.runId)
      .eq('state', update.state);
    throw failed;
  }
}

/** The run's state on the to-do it came from. True when that to-do is this person's. */
async function showOnTodo(
  admin: AnySupabaseClient,
  userId: string,
  update: RunUpdate,
  url: string | null
): Promise<boolean> {
  const todoId = todoOfRef(update.ref);
  if (!todoId) {
    return false;
  }
  const tasks = () => fromTable(admin, DATABASE_TABLES.TASKS);
  const { data, error: unread } = await tasks()
    .select('id, loki_run')
    .eq('id', todoId)
    .eq('created_by', userId)
    .maybeSingle();
  if (unread) {
    throw unread;
  }
  if (!data) {
    return false;
  }
  const stored = (data as { loki_run: unknown }).loki_run;
  const before = lokiRunOf(stored);
  // A to-do sent twice shows the newest run: the older one's end does not cover it.
  const beganLater =
    before &&
    before.runId !== update.runId &&
    !isFinalRun(before.state) &&
    isFinalRun(update.state);
  if (!beganLater) {
    const { error } = await tasks()
      .update({
        loki_run: {
          run_id: update.runId,
          project: update.project.name,
          state: update.state,
          url,
          summary: update.summary,
        },
      })
      .eq('id', todoId)
      .eq('created_by', userId);
    if (error) {
      throw error;
    }
  }
  return true;
}

/** What the waiting bot is told: Loki's own words, marked as such. Pure. */
export function lineForBot(update: RunUpdate): string {
  return [
    `${lokiRunWords({ state: update.state, project: update.project.name })}. Run ${update.runId}.`,
    update.summary ? `Loki's summary: ${update.summary}` : 'Loki sent no summary.',
  ].join('\n');
}

async function tellPerson(
  admin: AnySupabaseClient,
  userId: string,
  update: RunUpdate,
  actionUrl: string | null
): Promise<void> {
  const words = [update.task, update.summary].filter(Boolean).join(': ');
  const sent = await new NotificationService(admin).createNotification({
    recipientUserId: userId,
    type: 'system',
    title: lokiRunWords({ state: update.state, project: update.project.name }),
    message: words.length > NOTICE_MAX ? `${words.slice(0, NOTICE_MAX - 1)}…` : words || null,
    actionUrl,
    metadata: { kind: 'loki_run', runId: update.runId, state: update.state },
  });
  if (!sent.success) {
    throw new Error(sent.error ?? 'The notice was not stored');
  }
}
