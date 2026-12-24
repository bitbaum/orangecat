/**
 * A person's own to-do list: the bodies behind create_task, set_reminder,
 * complete_task and update_task, and the read of what is still open.
 *
 * Two callers run them, as with the Loki hands: the Cat's handlers, and a
 * bot's work loop when its owner switched that hand to "on its own". One
 * body each, so both get the same parsing, the same refusals and the same
 * words. Every one checks the row is the person's own before it touches it:
 * a routine runs with the service-role client, where row-level security
 * does not.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { TASK_STATUSES } from '@/config/tasks';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { instantToWallTime, isValidTimeZone, wallTimeToUtc } from '@/utils/timezone';
import { parseReminderDate } from './when';
import { knownDue, momentText, whenText } from './when-text';
import { FALLBACK_ZONE } from './zone';
import {
  linksIn,
  TASK_ATTACHMENTS_MAX,
  taskAttachmentsOf,
  type TaskAttachment,
} from './task-attachment-shape';

export interface PlannerOutcome {
  success: boolean;
  data?: unknown;
  error?: string;
}

/** Whose clock the words are read in, and what "now" is in a test. */
export interface TaskWriteOptions {
  zone?: string | null;
  now?: Date;
}

/** The stored date as the person is told it: never the words they used. */
const dueText = (iso: string, opts: TaskWriteOptions) =>
  momentText(iso, isValidTimeZone(opts.zone) ? opts.zone : FALLBACK_ZONE);

const unreadableWhen = (words: string) =>
  `I could not read when to remind you from "${words.slice(0, 80)}". Say a day and a time, such as "tomorrow at 9".`;

export async function createTask(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  // DB columns: current_status (not status), task_type enum: one_time|recurring_scheduled|recurring_as_needed,
  // category enum: cleaning|maintenance|admin|inventory|it|kitchen|workshop|logistics|other,
  // priority enum: low|normal|high|urgent (not medium — map 'medium' defensively)
  const rawPriority = (params.priority as string) || 'normal';
  const priority = rawPriority === 'medium' ? 'normal' : rawPriority;
  // Accept both `description` and `notes` — system prompt documents `notes`
  const description =
    (params.description as string | null) || (params.notes as string | null) || null;
  // A link in the words becomes a link on the task; the title keeps the words.
  const { rest, links } = linksIn(String(params.title ?? ''));
  const attachments = [
    ...(Array.isArray(params.attachments) ? taskAttachmentsOf(params.attachments) : []),
    ...links,
  ].slice(0, TASK_ATTACHMENTS_MAX);
  const title = (rest || links[0]?.label || String(params.title ?? '')).slice(0, 200);
  const dueWords = String(params.due_date ?? '').trim();
  // A to-do with an unreadable date is still worth keeping; the answer says it has none.
  const due = parseReminderDate(dueWords, { ...opts, dayAt: DUE_DAY_TIME });

  const { data, error } = await supabase
    .from(DATABASE_TABLES.TASKS)
    .insert({
      created_by: userId,
      title,
      description,
      attachments,
      priority,
      task_type: 'one_time',
      category: 'other',
      current_status: TASK_STATUSES.IDLE,
      due_date: due,
    })
    .select()
    .single();

  if (error) {
    return { success: false, error: error.message };
  }
  const dueNote = due
    ? `, due ${dueText(due, opts)}`
    : dueWords
      ? `. It has no date, because I could not read one from "${dueWords.slice(0, 80)}".`
      : '';
  return {
    success: true,
    data: { ...data, displayMessage: `✅ Task created: "${title}"${dueNote}` },
  };
}

export async function setReminder(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  // System prompt documents: title, due_date (ISO or natural language), notes
  // Handler also accepts legacy aliases: message (→title), when (→due_date)
  const title =
    (params.title as string | undefined) || (params.message as string | undefined) || '';
  const when = (params.due_date as string | undefined) || (params.when as string | undefined) || '';
  const notes = (params.notes as string | undefined) || null;

  if (!title) {
    return { success: false, error: 'title is required for set_reminder' };
  }

  // A reminder that never rings is worse than none: with no readable time it
  // is not made, and the person is asked.
  const dueDate = parseReminderDate(when, opts);
  if (!dueDate) {
    return { success: false, error: unreadableWhen(when) };
  }

  const description = notes ? `Reminder set by My Cat\nNotes: ${notes}` : `Reminder set by My Cat`;

  const { data, error } = await supabase
    .from(DATABASE_TABLES.TASKS)
    .insert({
      created_by: userId,
      title,
      description,
      priority: 'normal',
      task_type: 'one_time',
      category: 'other',
      current_status: TASK_STATUSES.IDLE,
      is_reminder: true,
      due_date: dueDate,
    })
    .select()
    .single();

  if (error) {
    return { success: false, error: error.message };
  }

  return {
    success: true,
    data: {
      ...data,
      displayMessage: `Reminder set for ${dueText(dueDate, opts)}: "${title}"`,
    },
  };
}

export async function completeTask(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>
): Promise<PlannerOutcome> {
  const taskId = params.task_id as string;
  const notes = (params.notes as string | null) || null;

  // First fetch the task to confirm it belongs to this user and isn't already completed
  const { data: task, error: taskError } = await supabase
    .from(DATABASE_TABLES.TASKS)
    .select('id, title, task_type, is_completed, created_by')
    .eq('id', taskId)
    .single();

  if (taskError || !task) {
    return { success: false, error: 'Task not found' };
  }

  if (task.created_by !== userId) {
    return { success: false, error: 'You can only complete your own tasks' };
  }

  if (task.is_completed && task.task_type === 'one_time') {
    return { success: false, error: `Task "${task.title}" is already completed` };
  }

  // Insert into task_completions — the DB trigger handles status reset and one-time completion
  const { error: completionError } = await supabase.from(DATABASE_TABLES.TASK_COMPLETIONS).insert({
    task_id: taskId,
    completed_by: userId,
    completed_at: new Date().toISOString(),
    notes,
    duration_minutes: null,
  });

  if (completionError) {
    return { success: false, error: completionError.message };
  }

  return {
    success: true,
    data: {
      task_id: taskId,
      title: task.title,
      displayMessage: `✅ Marked "${task.title}" as completed`,
    },
  };
}

export async function updateTask(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: TaskWriteOptions = {}
): Promise<PlannerOutcome> {
  // Update mutable fields of a task/reminder. Ownership is verified via created_by.
  // Accepts natural-language due_date (same parser as set_reminder).
  const taskId = params.task_id as string;

  // Fetch to verify ownership and get current title for display
  const { data: task, error: fetchError } = await supabase
    .from(DATABASE_TABLES.TASKS)
    .select('id, title, created_by, is_reminder')
    .eq('id', taskId)
    .single();

  if (fetchError || !task) {
    return { success: false, error: 'Task not found' };
  }

  if (task.created_by !== userId) {
    return { success: false, error: 'You can only update your own tasks' };
  }

  // Build the update payload — only include fields the caller explicitly provided
  const updates: Record<string, unknown> = {};

  if (params.title !== undefined) {
    updates.title = params.title as string;
  }
  if (params.notes !== undefined) {
    updates.description = params.notes as string;
  }
  if (params.priority !== undefined) {
    const rawPriority = params.priority as string;
    updates.priority = rawPriority === 'medium' ? 'normal' : rawPriority;
  }
  if (params.due_date !== undefined) {
    // Nothing said is "no date" (the page's own button); words that cannot be
    // read change nothing.
    const words = String(params.due_date ?? '').trim();
    const due = parseReminderDate(words, {
      ...opts,
      ...(task.is_reminder ? {} : { dayAt: DUE_DAY_TIME }),
    });
    if (words && !due) {
      return { success: false, error: unreadableWhen(words) };
    }
    updates.due_date = due;
    // One that has rung stays marked as rung (reminders.ts), so moved to a
    // later time it would never ring again.
    if (due && Date.parse(due) > (opts.now ?? new Date()).getTime()) {
      updates.reminded_at = null;
    }
  }

  if (Object.keys(updates).length === 0) {
    return {
      success: false,
      error: 'No fields to update — provide at least one of: title, notes, due_date, priority',
    };
  }

  const { data, error } = await supabase
    .from(DATABASE_TABLES.TASKS)
    .update(updates)
    .eq('id', taskId)
    .eq('created_by', userId)
    .select('id, title, due_date, priority')
    .single();

  if (error) {
    return { success: false, error: error.message };
  }

  const updatedTitle =
    ((data as Record<string, unknown>)?.title as string) ?? (task.title as string);
  const displayMessage = updates.due_date
    ? `📅 Updated "${updatedTitle}", now due ${dueText(updates.due_date as string, opts)}`
    : `✏️ Updated "${updatedTitle}"${updates.due_date === null ? '. It has no date now.' : ''}`;

  return { success: true, data: { ...data, displayMessage } };
}

/** How many open tasks a read hands over: a list to act on, not an archive. */
export const OPEN_TASKS_MAX = 25;

export interface OpenTask {
  id: string;
  title: string;
  dueDate: string | null;
  priority: string;
  isReminder: boolean;
  /** Who it was handed to, and how that stands. */
  delegate: TaskDelegate | null;
  /** Photos, files and links it carries. */
  attachments: TaskAttachment[];
}

/** A task handed to a bot: who has it, and what came back. */
export interface TaskDelegate {
  assistantId: string;
  state: 'working' | 'reported' | 'failed';
  /** The first lines of what the bot reported, or why it could not run. */
  note: string | null;
}

const OPEN_TASK_COLUMNS =
  'id, title, due_date, priority, is_reminder, delegate_assistant_id, delegate_state, delegate_note, attachments';

/** Pure. */
export function delegateOf(t: Record<string, unknown>): TaskDelegate | null {
  const state = t.delegate_state;
  return typeof t.delegate_assistant_id === 'string' &&
    (state === 'working' || state === 'reported' || state === 'failed')
    ? {
        assistantId: t.delegate_assistant_id,
        state,
        note: typeof t.delegate_note === 'string' ? t.delegate_note : null,
      }
    : null;
}

/** The person's open tasks and reminders: what is due soonest first, undated last. */
export async function readOpenTasks(
  supabase: AnySupabaseClient,
  userId: string
): Promise<OpenTask[] | null> {
  const { data, error } = await supabase
    .from(DATABASE_TABLES.TASKS)
    .select(OPEN_TASK_COLUMNS)
    .eq('created_by', userId)
    .eq('is_completed', false)
    .eq('is_archived', false)
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(OPEN_TASKS_MAX);
  if (error) {
    return null;
  }
  const tasks = ((data ?? []) as Array<Record<string, unknown>>).map(t => ({
    id: String(t.id),
    title: String(t.title ?? ''),
    dueDate: knownDue(t.due_date as string | null),
    priority: String(t.priority ?? 'normal'),
    isReminder: t.is_reminder === true,
    delegate: delegateOf(t),
    attachments: taskAttachmentsOf(t.attachments),
  }));
  // A date that was not one sorted first; without it the task goes with the undated.
  return [...tasks.filter(t => t.dueDate), ...tasks.filter(t => !t.dueDate)];
}

/** The list as a model and a person both read it; each line carries the id a change needs. Pure. */
export function openTasksText(
  tasks: readonly OpenTask[],
  zone: string | null,
  now: Date = new Date()
): string {
  if (tasks.length === 0) {
    return 'Nothing is open on your to-do list.';
  }
  const line = (t: OpenTask) => {
    const when = t.dueDate
      ? `${Date.parse(t.dueDate) < now.getTime() ? 'overdue since' : 'due'} ${whenText(t.dueDate, false, zone)}`
      : 'no date';
    const flag = t.priority === 'urgent' || t.priority === 'high' ? ` · ${t.priority}` : '';
    return `- ${t.title}${t.isReminder ? ' (reminder)' : ''} · ${when}${flag} [task_id: ${t.id}]`;
  };
  return [`${tasks.length} open on your to-do list:`, ...tasks.map(line)].join('\n');
}

/** The wall time a task "due that day" is stored at: the day's last minute. */
export const DUE_DAY_TIME = '23:59';

export interface ListTask {
  id: string;
  title: string;
  /** The day it is due in the person's own clock, or null. */
  dueDay: string | null;
  isReminder: boolean;
  priority: string;
  delegate: TaskDelegate | null;
  attachments: TaskAttachment[];
}

export interface TaskListPage {
  /** Today in the person's own clock. */
  today: string;
  tasks: ListTask[];
}

/** The open list as the page draws it: each task with the DAY it is due, in the person's zone. Pure. */
export function taskListPage(
  tasks: readonly OpenTask[],
  zone: string | null,
  now: Date = new Date()
): TaskListPage {
  const dayOf = (iso: string) =>
    zone && isValidTimeZone(zone) ? instantToWallTime(iso, zone).slice(0, 10) : iso.slice(0, 10);
  return {
    today: dayOf(now.toISOString()),
    tasks: tasks.map(t => ({
      id: t.id,
      title: t.title,
      dueDay: t.dueDate ? dayOf(t.dueDate) : null,
      isReminder: t.isReminder,
      priority: t.priority,
      delegate: t.delegate,
      attachments: t.attachments,
    })),
  };
}

/** A day as the instant a task due that day is stored at, in the person's zone. Pure. */
export function dueInstant(day: string, zone: string | null): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return null;
  }
  return zone && isValidTimeZone(zone)
    ? wallTimeToUtc(`${day}T${DUE_DAY_TIME}`, zone)
    : `${day}T${DUE_DAY_TIME}:00.000Z`;
}
