/**
 * Sending a to-do to Loki: its words go to one of the person's own projects,
 * and the to-do keeps where it went and how that stands.
 *
 * It is sent with ref "todo:<id>". Loki names that ref in every update about
 * the run, and the door those arrive at writes the same columns. Whatever is
 * written here is guarded by `loki_at`, so an update that is faster than our
 * own answer is not written over by it.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { getUserActorId } from '@/domain/actors';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { lokiAddress } from '@/config/ecosystem';
import { LOKI_TASK_MAX_LENGTH, sendTaskToLoki } from '@/services/loki/task-dispatch';
import { refuse, type PlannerRefusal } from './result';
import { findTodo } from './todo-read';
import { todoOf, type Todo, type TodoRow } from './todo-shape';
import { NO_SUCH_TODO, TODO_FAILED } from './todo-write';

export const todoRef = (id: string) => `todo:${id}`;

const NOTE_MAX = 1000;
/** States a run can still come back from. */
const OPEN_STATES: readonly unknown[] = ['waiting', 'working', 'needs_you'];
const KEPT = ['loki_state', 'loki_run_id', 'loki_project', 'loki_url', 'loki_note', 'loki_at'];

export const LOKI_NOT_LINKED =
  'Your account is not linked to Loki yet. Sign in to Loki with this account once, then send it again.';
const LOKI_UNSURE =
  'Loki did not answer, so it may or may not have this. Look in Loki before you send it again.';

/** What the agent is given: the title, the notes and the links it carries. Pure. */
export function lokiWordsOf(todo: Pick<Todo, 'title' | 'notes' | 'attachments'>): string {
  const links = todo.attachments.flatMap(a => (a.kind === 'link' ? [a.url] : []));
  return [todo.title, todo.notes, links.length ? `Links:\n${links.join('\n')}` : null]
    .filter(Boolean)
    .join('\n\n');
}

export type SentToLoki =
  | {
      ok: true;
      todo: Todo;
      /** False when Loki did not answer: it may have it. */
      certain: boolean;
    }
  | PlannerRefusal;

export async function sendTodoToLoki(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  project: string,
  opts: { zone: string; now?: Date; again?: boolean },
  send: typeof sendTaskToLoki = sendTaskToLoki
): Promise<SentToLoki> {
  const now = opts.now ?? new Date();
  const found = await findTodo(supabase, userId, id);
  if (found === 'failed') {
    return refuse('failed', TODO_FAILED);
  }
  if (!found || found.row.is_archived === true) {
    return refuse('not_found', NO_SUCH_TODO);
  }
  if (!found.mine) {
    return refuse('not_yours', 'Only the person who made this to-do can send it to Loki.');
  }
  const { row } = found;
  if (row.is_completed === true) {
    return refuse('conflict', 'This to-do is ticked off. Open it again before you send it.');
  }
  const shape = (r: TodoRow) => todoOf(r, { viewer: userId, zone: opts.zone, now });
  const words = lokiWordsOf(shape(row));
  if (words.length > LOKI_TASK_MAX_LENGTH) {
    return refuse(
      'invalid',
      `This is too long for Loki, which takes ${LOKI_TASK_MAX_LENGTH} characters. Shorten the notes and send it again.`
    );
  }
  const actorId = await getUserActorId(supabase, userId);
  if (!actorId) {
    return refuse('conflict', LOKI_NOT_LINKED);
  }

  const table = () => fromTable(supabase, DATABASE_TABLES.TASKS);
  const { data: keptData, error: keptError } = await table()
    .select(KEPT.join(', '))
    .eq('id', id)
    .eq('created_by', userId)
    .maybeSingle();
  if (keptError || !keptData) {
    return refuse('failed', TODO_FAILED);
  }
  const kept = keptData as TodoRow;
  if (OPEN_STATES.includes(kept.loki_state) && !opts.again) {
    return refuse('conflict', 'This is in Loki already. See how it stands there first.');
  }

  /** Write only if nothing else wrote about Loki since `seen`. */
  const writeIf = async (seen: unknown, columns: TodoRow): Promise<TodoRow | null> => {
    const query = table().update(columns).eq('id', id).eq('created_by', userId);
    const { data } = await (seen ? query.eq('loki_at', seen) : query.is('loki_at', null)).select(
      'id'
    );
    return Array.isArray(data) ? ((data[0] as TodoRow | undefined) ?? null) : null;
  };
  // Taken before it is sent: two taps at once are one run, not two.
  const claimed = now.toISOString();
  const taken = await writeIf(kept.loki_at, {
    loki_state: 'waiting',
    loki_run_id: null,
    loki_project: project.slice(0, 200),
    loki_url: null,
    loki_note: null,
    loki_at: claimed,
  });
  if (!taken) {
    return refuse('conflict', 'This was just sent. Look at it again in a moment.');
  }

  const sent = await send({
    actorId,
    task: words,
    projects: [project],
    // A to-do can wait its turn behind what the project is doing now.
    queueIfBusy: true,
    ref: todoRef(id),
  });
  const result = sent.ok ? sent.results[0] : undefined;
  const unsure = sent.ok ? !result : sent.unsure === true;
  if (unsure) {
    await writeIf(claimed, { loki_note: LOKI_UNSURE });
  } else if (!result?.ok) {
    // It did not go: the to-do is as it was before.
    await writeIf(claimed, Object.fromEntries(KEPT.map(c => [c, kept[c] ?? null])));
    const why = sent.ok ? result?.message : sent.detail;
    return refuse(
      'conflict',
      why ? `It was not sent. ${why}` : 'It was not sent. Loki could not take it just now.'
    );
  } else {
    await writeIf(claimed, {
      loki_state: result.mode === 'queued' ? 'waiting' : 'working',
      loki_run_id: result.runId?.slice(0, 100) ?? null,
      loki_project: result.project.slice(0, 200),
      loki_url: lokiAddress(result.statusUrl),
      loki_note: result.message?.slice(0, NOTE_MAX) ?? null,
      loki_at: new Date(now.getTime() + 1).toISOString(),
    });
  }
  const after = await findTodo(supabase, userId, id);
  return after && after !== 'failed'
    ? { ok: true, todo: shape(after.row), certain: !unsure }
    : refuse('failed', 'It was sent, but this to-do could not be read again. Reload the page.');
}
