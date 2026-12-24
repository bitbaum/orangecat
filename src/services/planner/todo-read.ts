/**
 * Reading to-dos: a person's own, and the ones somebody asked them to do.
 *
 * Every query names whose rows it wants. A bot's work loop and a program
 * outside come here with the service-role client, where row-level security
 * does not apply.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { REQUEST_STATUSES } from '@/config/tasks';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { TODO_COLUMNS, todoOf, type Todo, type TodoAsk, type TodoRow } from './todo-shape';

/** How many a read hands over unless asked for more; what is left out is counted, never dropped silently. */
export const TODOS_PER_PAGE = 50;
export const TODOS_PER_PAGE_MAX = 200;
/** People asked of one person at once; more than this is not a list any more. */
const ASKS_MAX = 200;
const NO_SUCH_ID = '22P02';

interface AskRow {
  id: string;
  task_id: string;
  requested_by: string;
  message: string | null;
  status: string;
}

const ASK_COLUMNS = 'id, task_id, requested_by, message, status';

async function askersOf(
  supabase: AnySupabaseClient,
  asks: readonly AskRow[]
): Promise<Map<string, TodoAsk>> {
  const out = new Map<string, TodoAsk>();
  if (asks.length === 0) {
    return out;
  }
  const { data } = await fromTable(supabase, DATABASE_TABLES.PROFILES)
    .select('id, username, display_name:name')
    .in('id', [...new Set(asks.map(a => a.requested_by))]);
  const people = new Map(
    ((data ?? []) as Array<{ id: string; username?: string; display_name?: string }>).map(p => [
      p.id,
      p.display_name || p.username,
    ])
  );
  for (const a of asks) {
    out.set(a.task_id, {
      id: a.requested_by,
      name: people.get(a.requested_by) || 'Someone',
      message: a.message ?? null,
      accepted: a.status === REQUEST_STATUSES.ACCEPTED,
    });
  }
  return out;
}

/** What others asked of this person and they did not turn down. */
async function openAsks(supabase: AnySupabaseClient, userId: string): Promise<AskRow[]> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.TASK_REQUESTS)
    .select(ASK_COLUMNS)
    .eq('requested_user_id', userId)
    .in('status', [REQUEST_STATUSES.PENDING, REQUEST_STATUSES.ACCEPTED])
    .order('created_at', { ascending: false })
    .limit(ASKS_MAX);
  return (data ?? []) as AskRow[];
}

export interface TodoPage {
  todos: Todo[];
  /** How many there are in all. */
  total: number;
  /** How many come after these. */
  more: number;
}

export interface ReadTodosOptions {
  zone: string | null;
  now?: Date;
  state?: 'open' | 'done';
  limit?: number;
  offset?: number;
}

const within = (value: number | undefined, low: number, high: number, unsaid: number) =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value as number))) : unsaid;

/**
 * A page of the list, or null when it could not be read. Open: what is due
 * soonest first, undated last. Done: the latest first.
 */
export async function readTodos(
  supabase: AnySupabaseClient,
  userId: string,
  opts: ReadTodosOptions
): Promise<TodoPage | null> {
  const now = opts.now ?? new Date();
  const done = opts.state === 'done';
  const limit = within(opts.limit, 1, TODOS_PER_PAGE_MAX, TODOS_PER_PAGE);
  const offset = within(opts.offset, 0, 100_000, 0);
  // A finished one that somebody asked for stays on the list of who asked.
  const asks = done ? [] : await openAsks(supabase, userId);
  let query = fromTable(supabase, DATABASE_TABLES.TASKS).select(TODO_COLUMNS, { count: 'exact' });
  query = asks.length
    ? query.or(`created_by.eq.${userId},id.in.(${asks.map(a => a.task_id).join(',')})`)
    : query.eq('created_by', userId);
  query = query.eq('is_completed', done).eq('is_archived', false);
  query = done
    ? query.order('completed_at', { ascending: false })
    : query
        .order('due_date', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });
  const { data, error, count } = await (offset > 0
    ? query.range(offset, offset + limit - 1)
    : query.limit(limit));
  if (error) {
    return null;
  }
  const rows = (data ?? []) as TodoRow[];
  const askers = await askersOf(
    supabase,
    asks.filter(a => rows.some(r => r.id === a.task_id && r.created_by !== userId))
  );
  const todos = rows.map(row =>
    todoOf(row, { viewer: userId, zone: opts.zone, now, askedBy: askers.get(String(row.id)) })
  );
  const total = typeof count === 'number' ? count : offset + rows.length;
  return {
    // A stored date that is not one sorted first; without it the task goes with the undated.
    todos: done ? todos : [...todos.filter(t => t.due), ...todos.filter(t => !t.due)],
    total,
    more: Math.max(0, total - offset - rows.length),
  };
}

/** Rows a stamp looks at; the count beside them tells when an older one went. */
const STAMPS_MAX = 1000;

/**
 * What a program compares to know whether the list changed, without reading
 * the list: of each to-do its id, when it last changed, and what only time
 * changes (overdue, and how it stands with a bot).
 */
export async function todoStamps(
  supabase: AnySupabaseClient,
  userId: string,
  opts: { zone: string; now: Date; state: 'open' | 'done' }
): Promise<unknown> {
  const done = opts.state === 'done';
  const asks = done ? [] : await openAsks(supabase, userId);
  let query = fromTable(supabase, DATABASE_TABLES.TASKS).select(
    'id, created_by, updated_at, due_date, due_has_time, is_completed, delegate_assistant_id, ' +
      'delegate_state, delegate_turn_at, delegate_waits',
    { count: 'exact' }
  );
  query = asks.length
    ? query.or(`created_by.eq.${userId},id.in.(${asks.map(a => a.task_id).join(',')})`)
    : query.eq('created_by', userId);
  const { data, error, count } = await query
    .eq('is_completed', done)
    .eq('is_archived', false)
    .order('updated_at', { ascending: false })
    .limit(STAMPS_MAX);
  if (error) {
    // Not known is never "nothing changed".
    return opts.now.getTime();
  }
  return [
    count,
    asks.map(a => [a.task_id, a.status]),
    ((data ?? []) as TodoRow[]).map(row => {
      const todo = todoOf(row, { viewer: userId, zone: opts.zone, now: opts.now });
      return [todo.id, todo.updated_at, todo.overdue, todo.bot?.state ?? null];
    }),
  ];
}

export interface FoundTodo {
  row: TodoRow;
  mine: boolean;
  askedBy: TodoAsk | null;
}

/**
 * One to-do this person may see: their own, or one they were asked to do and
 * did not turn down. Null when there is none; 'failed' when it could not be
 * read, which is not the same thing.
 */
export async function findTodo(
  supabase: AnySupabaseClient,
  userId: string,
  id: string
): Promise<FoundTodo | null | 'failed'> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.TASKS)
    .select(TODO_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) {
    return error.code === NO_SUCH_ID ? null : 'failed';
  }
  const row = data as TodoRow | null;
  if (!row) {
    return null;
  }
  if (row.created_by === userId) {
    return { row, mine: true, askedBy: null };
  }
  const { data: asked, error: askError } = await fromTable(supabase, DATABASE_TABLES.TASK_REQUESTS)
    .select(ASK_COLUMNS)
    .eq('task_id', id)
    .eq('requested_user_id', userId)
    .neq('status', REQUEST_STATUSES.DECLINED)
    .limit(1);
  if (askError) {
    return 'failed';
  }
  const ask = ((asked ?? []) as AskRow[])[0];
  return ask
    ? { row, mine: false, askedBy: (await askersOf(supabase, [ask])).get(ask.task_id) ?? null }
    : null;
}

/** One to-do in the shape a list has it; null when it is not theirs to see. */
export async function readTodo(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  opts: { zone: string | null; now?: Date }
): Promise<Todo | null> {
  const found = await findTodo(supabase, userId, id);
  return found && found !== 'failed'
    ? todoOf(found.row, {
        viewer: userId,
        zone: opts.zone,
        now: opts.now ?? new Date(),
        askedBy: found.askedBy,
      })
    : null;
}
