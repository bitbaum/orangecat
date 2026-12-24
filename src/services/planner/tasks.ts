/**
 * A person's own to-do list in words: the bodies behind create_task,
 * set_reminder, complete_task and update_task, and the read of what is open.
 *
 * Two callers run them, as with the Loki hands: the Cat's handlers, and a
 * bot's work loop when its owner switched that hand to "on its own". The
 * reading and writing is todo-read.ts and todo-write.ts, which the pages and
 * programs outside call too; here it is only put into sentences.
 */
import { isValidTimeZone } from '@/utils/timezone';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { DUE_DAY_TIME, dueInstant, duePartsOf, dueWords } from './due';
import type { LokiRunOnTodo } from './hand-over-shape';
import type { PlannerRefusal } from './result';
import type { TaskAttachment } from './task-attachment-shape';
import { readTodos, type TodoPage } from './todo-read';
import { delegateOf, type TaskDelegate, type Todo } from './todo-shape';
import { addTodo, changeTodo, type TodoFields, type TodoWriteOptions } from './todo-write';
import { dayText, whenText } from './when-text';

export { delegateOf, DUE_DAY_TIME, dueInstant };
export type { TaskDelegate };

export interface PlannerOutcome {
  success: boolean;
  data?: unknown;
  error?: string;
}

/** Whose clock the words are read in, what "now" is in a test, and who writes. */
export type TaskWriteOptions = TodoWriteOptions;

const failure = (refused: PlannerRefusal): PlannerOutcome => ({
  success: false,
  error: refused.error,
});

const unreadableWhen = (words: string) =>
  `I could not read when to remind you from "${words.slice(0, 80)}". Say a day and a time, such as "tomorrow at 9".`;

/** The due date as the person is told it: never the words they used. */
const dueOf = (todo: Todo, opts: TaskWriteOptions) =>
  todo.due ? dueWords(todo.due, todo.due_has_time, opts.zone) : '';

const often = (todo: Todo) => (todo.repeats ? `, ${todo.repeats.words}` : '');

const said = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

export async function createTask(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  const due = String(params.due_date ?? '').trim();
  const fields: TodoFields & { attachments?: TaskAttachment[] } = {
    title: said(params.title),
    // Accept both `description` and `notes`: the system prompt documents `notes`.
    notes: said(params.description) || said(params.notes) || null,
    priority: said(params.priority),
    repeats: said(params.repeats) || undefined,
    ...(Array.isArray(params.attachments)
      ? { attachments: params.attachments as TaskAttachment[] }
      : {}),
  };
  let made = await addTodo(supabase, userId, { ...fields, due: due || undefined }, opts);
  // A to-do with an unreadable date is still worth keeping; the answer says it has none.
  const undated = !made.ok && made.code === 'unreadable' && due !== '';
  if (undated) {
    made = await addTodo(supabase, userId, fields, opts);
  }
  if (!made.ok) {
    return failure(made);
  }
  const { todo } = made;
  const dueNote = todo.due
    ? `, due ${dueOf(todo, opts)}${often(todo)}`
    : undated
      ? `. It has no date, because I could not read one from "${due.slice(0, 80)}".`
      : '';
  return {
    success: true,
    data: { ...todo, displayMessage: `✅ Task created: "${todo.title}"${dueNote}` },
  };
}

export async function setReminder(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  // The system prompt documents: title, due_date (ISO or natural language), notes.
  // Legacy aliases are accepted: message (title), when (due_date).
  const title = said(params.title) || said(params.message) || '';
  const when = said(params.due_date) || said(params.when) || '';
  if (!title) {
    return { success: false, error: 'title is required for set_reminder' };
  }
  // A reminder that never rings is worse than none: with no readable time it
  // is not made, and the person is asked.
  if (!when.trim()) {
    return { success: false, error: unreadableWhen(when) };
  }
  const made = await addTodo(
    supabase,
    userId,
    {
      title,
      notes: said(params.notes) || null,
      due: when,
      reminder: true,
      repeats: said(params.repeats) || undefined,
    },
    opts
  );
  if (!made.ok) {
    return made.code === 'unreadable' && !params.repeats
      ? { success: false, error: unreadableWhen(when) }
      : failure(made);
  }
  return {
    success: true,
    data: {
      ...made.todo,
      displayMessage: `Reminder set for ${dueOf(made.todo, opts)}${often(made.todo)}: "${made.todo.title}"`,
    },
  };
}

export async function completeTask(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  const done = await changeTodo(
    supabase,
    userId,
    String(params.task_id ?? ''),
    { done: true },
    { ...opts, tick: { notes: said(params.notes) || null } }
  );
  if (!done.ok) {
    return failure(done);
  }
  const { todo } = done;
  const next = todo.done ? '' : `. It comes back on ${dueOf(todo, opts)}`;
  return {
    success: true,
    data: {
      task_id: todo.id,
      title: todo.title,
      displayMessage: done.already
        ? `"${todo.title}" was already ticked off${next}`
        : `✅ Marked "${todo.title}" as completed${next}`,
    },
  };
}

export async function updateTask(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  const text = (v: unknown) => (v === undefined ? undefined : String(v ?? ''));
  const fields: TodoFields = {
    title: text(params.title),
    notes: text(params.notes),
    priority: text(params.priority),
    // Nothing said is "no date" (the page's own button).
    due: text(params.due_date),
    repeats: text(params.repeats),
    ...(params.reminder === undefined
      ? {}
      : { reminder: params.reminder === true || params.reminder === 'true' }),
  };
  if (Object.values(fields).every(v => v === undefined)) {
    return {
      success: false,
      error: 'No fields to update — provide at least one of: title, notes, due_date, priority',
    };
  }
  const changed = await changeTodo(supabase, userId, String(params.task_id ?? ''), fields, opts);
  if (!changed.ok) {
    return failure(changed);
  }
  const { todo } = changed;
  const dated = fields.due !== undefined || fields.repeats !== undefined;
  return {
    success: true,
    data: {
      ...todo,
      displayMessage:
        dated && todo.due
          ? `📅 Updated "${todo.title}", now due ${dueOf(todo, opts)}${often(todo)}`
          : `✏️ Updated "${todo.title}"${dated ? '. It has no date now.' : ''}`,
    },
  };
}

/** How many open tasks one read hands to a model; the text says how many more there are. */
export const OPEN_TASKS_MAX = 25;

/** One open to-do as the words and the page's rows need it. */
export interface OpenTask {
  id: string;
  title: string;
  dueDate: string | null;
  /** False when only a day was named; unsaid, the stored minute has to tell. */
  dueHasTime?: boolean;
  priority: string;
  isReminder: boolean;
  /** "every Monday", for one that comes back. */
  repeats?: string | null;
  /** Who asked for it, when it is not the person's own. */
  askedBy?: Todo['asked_by'];
  /** Who it was handed to, and how that stands. */
  delegate: TaskDelegate | null;
  /** The last word from Loki, when work on it was sent there. */
  loki?: LokiRunOnTodo | null;
  /** 'me', 'cat', or the id of the bot or program that made it. */
  madeBy?: string | null;
  /** Photos, files and links it carries. */
  attachments: TaskAttachment[];
}

/** Pure. */
export function openTaskOf(todo: Todo): OpenTask {
  return {
    id: todo.id,
    title: todo.title,
    dueDate: todo.due,
    dueHasTime: todo.due_has_time,
    priority: todo.priority,
    isReminder: todo.reminder,
    repeats: todo.repeats?.words ?? null,
    askedBy: todo.asked_by,
    delegate: todo.bot,
    loki: todo.loki,
    madeBy: todo.made_by,
    attachments: todo.attachments,
  };
}

/** The person's open tasks and reminders: what is due soonest first, undated last. */
export async function readOpenTasks(
  supabase: AnySupabaseClient,
  userId: string,
  zone: string | null = null
): Promise<OpenTask[] | null> {
  const page = await readTodos(supabase, userId, { zone, limit: OPEN_TASKS_MAX });
  return page?.todos.map(openTaskOf) ?? null;
}

/** The list as a model and a person both read it; each line carries the id a change needs. Pure. */
export function openTasksText(
  tasks: readonly OpenTask[],
  zone: string | null,
  now: Date = new Date(),
  /** How many there are in all, and which page this is. */
  list: { total?: number; page?: number } = {}
): string {
  const total = list.total ?? tasks.length;
  const page = list.page ?? 1;
  if (tasks.length === 0) {
    return page > 1
      ? `There is nothing on page ${page} of your to-do list.`
      : 'Nothing is open on your to-do list.';
  }
  const line = (t: OpenTask) => {
    const known = isValidTimeZone(zone) ? zone : null;
    const parts = t.dueDate ? duePartsOf(t.dueDate, t.dueHasTime, known) : null;
    const when =
      t.dueDate && parts
        ? `${Date.parse(t.dueDate) < now.getTime() ? 'overdue since' : 'due'} ${
            parts.time ? whenText(t.dueDate, false, zone) : dayText(parts.day)
          }`
        : 'no date';
    const flag = t.priority === 'urgent' || t.priority === 'high' ? ` · ${t.priority}` : '';
    const repeat = t.repeats ? ` · ${t.repeats}` : '';
    const from = t.askedBy ? ` · asked by ${t.askedBy.name}` : '';
    return `- ${t.title}${t.isReminder ? ' (reminder)' : ''} · ${when}${repeat}${flag}${from} [task_id: ${t.id}]`;
  };
  const before = (page - 1) * OPEN_TASKS_MAX;
  const more = total - before - tasks.length;
  return [
    `${total} open on your to-do list:`,
    ...tasks.map(line),
    ...(more > 0 ? [`And ${more} more: read page ${page + 1} to see them.`] : []),
  ].join('\n');
}

/** One page of the open list in words, or null when it could not be read. */
export async function readOpenTasksText(
  supabase: AnySupabaseClient,
  userId: string,
  zone: string,
  pageAsked: unknown
): Promise<string | null> {
  const asked = Math.round(Number(pageAsked));
  const page = Number.isFinite(asked) && asked > 1 ? asked : 1;
  const read = await readTodos(supabase, userId, {
    zone,
    limit: OPEN_TASKS_MAX,
    offset: (page - 1) * OPEN_TASKS_MAX,
  });
  return (
    read && openTasksText(read.todos.map(openTaskOf), zone, new Date(), { total: read.total, page })
  );
}

export interface ListTask {
  id: string;
  title: string;
  /** The day it is due in the person's own clock, or null. */
  dueDay: string | null;
  /** The time, only when one was named. */
  dueTime?: string | null;
  isReminder: boolean;
  repeats?: string | null;
  priority: string;
  askedBy?: Todo['asked_by'];
  delegate: TaskDelegate | null;
  loki?: LokiRunOnTodo | null;
  madeBy?: string | null;
  /** The name of the program, when a connected one wrote it. */
  madeByName?: string;
  attachments: TaskAttachment[];
}

export interface TaskListPage {
  /** Today in the person's own clock. */
  today: string;
  tasks: ListTask[];
  /** How many there are in all, and how many come after these. */
  total?: number;
  more?: number;
}

/** The open list as the page draws it: each task with the DAY it is due, in the person's zone. Pure. */
export function taskListPage(
  tasks: readonly OpenTask[],
  zone: string | null,
  now: Date = new Date(),
  counts: Pick<TodoPage, 'total' | 'more'> | null = null
): TaskListPage {
  return {
    today: duePartsOf(now.toISOString(), true, zone).day,
    tasks: tasks.map(t => {
      const due = t.dueDate ? duePartsOf(t.dueDate, t.dueHasTime, zone) : null;
      return {
        id: t.id,
        title: t.title,
        dueDay: due?.day ?? null,
        dueTime: due?.time ?? null,
        isReminder: t.isReminder,
        repeats: t.repeats ?? null,
        priority: t.priority,
        askedBy: t.askedBy ?? null,
        delegate: t.delegate,
        loki: t.loki ?? null,
        madeBy: t.madeBy ?? null,
        attachments: t.attachments,
      };
    }),
    ...(counts ? { total: counts.total, more: counts.more } : {}),
  };
}
