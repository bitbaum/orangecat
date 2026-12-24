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
import { lokiAddress } from '@/config/ecosystem';
import { ROUTES } from '@/config/routes';
import { userOfActor } from '@/domain/actors';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { runEnded } from '@/services/planner/hand-over-answers';
import {
  isFinalRun,
  LOKI_RUN_STATES,
  lokiRunWords,
  type LokiRunState,
} from '@/services/planner/hand-over-shape';
import { todoOfRef } from './todo-ref';

const NOTICE_MAX = 300;
/** What the to-do's own columns take (tasks_loki_words_check). */
const RUN_ID_MAX = 100;
const URL_MAX = 1000;
const NOTE_MAX = 1000;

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
  const nothingNew: RunUpdateResult = { ok: true, duplicate: true, userId, bots: [] };

  const { data: told, error: unread } = await updates(admin)
    .select('state, issued_at')
    .eq('user_id', userId)
    .eq('run_id', update.runId);
  if (unread) {
    throw unread;
  }
  const words = (told ?? []) as Array<{ state: LokiRunState; issued_at: string }>;
  const issued = Date.parse(update.issuedAt);
  const latest = words.reduce<(typeof words)[number] | null>(
    (a, b) => (a && Date.parse(a.issued_at) >= Date.parse(b.issued_at) ? a : b),
    null
  );
  // An ended run stays ended, and an older word does not cover a newer one.
  const older = latest !== null && issued < Date.parse(latest.issued_at);
  if (words.some(w => isFinalRun(w.state)) || (older && !isFinalRun(update.state))) {
    return nothingNew;
  }
  const url = lokiAddress(update.url);
  const known = words.length > 0;
  if (words.some(w => w.state === update.state)) {
    if (latest?.state === update.state) {
      return nothingNew;
    }
    // Back to a state it was in before (it asked, was answered, works again):
    // the to-do says so, and the person is not told a second time.
    await showOnTodo(admin, userId, update, url, known);
    const { error: unkept } = await updates(admin)
      .update({ issued_at: new Date(issued).toISOString(), summary: update.summary })
      .eq('user_id', userId)
      .eq('run_id', update.runId)
      .eq('state', update.state);
    if (unkept) {
      throw unkept;
    }
    return { ok: true, duplicate: false, userId, bots: [] };
  }

  const { error } = await updates(admin).insert({
    user_id: userId,
    run_id: update.runId,
    state: update.state,
    project: update.project.name,
    task: update.task,
    summary: update.summary,
    url,
    ref: update.ref,
    issued_at: new Date(issued).toISOString(),
  });
  if (error) {
    // The same message twice at one moment: the other one is telling it.
    if (error.code === '23505') {
      return nothingNew;
    }
    throw error;
  }

  try {
    const onTodo = await showOnTodo(admin, userId, update, url, known);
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

const isOpenRun = (state: unknown) =>
  state === 'waiting' || LOKI_RUN_STATES.some(s => s === state && !isFinalRun(s));

/**
 * The run's state on the to-do it came from, in the columns "Send to Loki"
 * writes too (todo-loki.ts). True when that to-do is this person's.
 */
async function showOnTodo(
  admin: AnySupabaseClient,
  userId: string,
  update: RunUpdate,
  url: string | null,
  /** Loki spoke of this run before. */
  known: boolean
): Promise<boolean> {
  const todoId = todoOfRef(update.ref);
  if (!todoId) {
    return false;
  }
  const runId = update.runId.slice(0, RUN_ID_MAX);
  const tasks = () => fromTable(admin, DATABASE_TABLES.TASKS);
  // Read again when something else wrote in between: the to-do may be on its way to Loki.
  for (let round = 0; round < 3; round++) {
    const { data, error: unread } = await tasks()
      .select('id, loki_state, loki_run_id, loki_at')
      .eq('id', todoId)
      .eq('created_by', userId)
      .maybeSingle();
    if (unread) {
      throw unread;
    }
    if (!data) {
      return false;
    }
    const shown = data as {
      loki_state: string | null;
      loki_run_id: string | null;
      loki_at: string | null;
    };
    // A to-do sent twice shows the newest run. While that one is open, the end
    // of another, or more words about one already known, does not cover it.
    const another = (shown.loki_run_id ?? null) !== runId;
    const covered =
      another &&
      isOpenRun(shown.loki_state) &&
      (known || (Boolean(shown.loki_run_id) && isFinalRun(update.state)));
    if (covered) {
      return true;
    }
    // Always another moment than the one stored: that is how a sender still
    // waiting for Loki's answer sees that newer words are here already.
    const before = shown.loki_at ? Date.parse(shown.loki_at) : 0;
    const change = tasks()
      .update({
        loki_state: update.state,
        loki_run_id: runId,
        loki_project: update.project.name,
        loki_url: url && url.length <= URL_MAX ? url : null,
        loki_note: update.summary?.slice(0, NOTE_MAX) || null,
        loki_at: new Date(Math.max(Date.now(), before + 1)).toISOString(),
      })
      .eq('id', todoId)
      .eq('created_by', userId);
    const { data: written, error } = await (
      shown.loki_at ? change.eq('loki_at', shown.loki_at) : change.is('loki_at', null)
    ).select('id');
    if (error) {
      throw error;
    }
    if (Array.isArray(written) && written.length > 0) {
      return true;
    }
  }
  throw new Error('The to-do kept changing while the run was written on it');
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
