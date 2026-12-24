/**
 * Writing to-dos. Every caller comes here: the pages through the routes, the
 * Cat, the bots, and programs outside. Each write answers with the to-do as
 * it is now and the call that takes the change back.
 *
 * Only the person who made a to-do changes, moves or removes it. Somebody
 * they asked to do it can tick it off (todo-done.ts) and answer (todo-ask.ts).
 */
import { todayIn } from '@bitbaum/whenkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import { PRIORITY_OPTIONS, TASK_STATUSES } from '@/config/tasks';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { isValidTimeZone } from '@/utils/timezone';
import { dueAt, duePartsOf, readDue, REMINDER_TIME, type ReadDue } from './due';
import { anchored, firstDay, parseRule, readRepeat, ruleText, type RepeatRule } from './repeat';
import {
  cleanText,
  leastTrusted,
  readWordsFrom,
  refuse,
  writerId,
  writerWords,
  type PlannerRefusal,
  type UndoCall,
  type WordsFrom,
} from './result';
import {
  linksIn,
  TASK_ATTACHMENTS_MAX,
  taskAttachmentsOf,
  type TaskAttachment,
} from './task-attachment-shape';
import { finishTodo, reopenTodo, type TickDetails } from './todo-done';
import { findTodo, type FoundTodo } from './todo-read';
import { notesOf, TODO_COLUMNS, todoOf, type Todo, type TodoRow } from './todo-shape';
import { knownDue, zonedIso } from './when-text';
import { FALLBACK_ZONE } from './zone';

/** What can be said about a to-do. Leave a field out to leave it as it is. */
export interface TodoFields {
  title?: string;
  notes?: string | null;
  /** A day, a time, or words ("tomorrow 9"); null or '' = no date. */
  due?: string | null;
  priority?: string;
  /** Ring at `due`; a day with no time rings at nine. */
  reminder?: boolean;
  /** A rule or words ("every Monday"); null or '' = once. */
  repeats?: string | null;
}

export interface TodoChange extends TodoFields {
  done?: boolean;
  /** True takes it off the list, false puts it back. */
  removed?: boolean;
}

export interface TodoWriteOptions {
  zone?: string | null;
  now?: Date;
  /** Who writes: 'me', 'cat', or the id of a bot or a program. */
  madeBy?: string | null;
  /** Whose words these are, when they are not the writer's own. */
  wordsFrom?: WordsFrom;
  /** About the tick, when `done` changes. */
  tick?: TickDetails;
}

export type TodoResult =
  | {
      ok: true;
      todo: Todo;
      undo: UndoCall;
      /** True when it already was what was asked for. */
      already: boolean;
      /** The tick, to take back exactly that one. */
      completionId: string | null;
    }
  | PlannerRefusal;

const TITLE_MAX = 200;
const NOTES_MAX = 5000;

export const NO_SUCH_TODO = 'That to-do is not on your list any more.';
export const TODO_FAILED = 'That could not be saved just now. Try again.';
const NOT_YOURS =
  'Only the person who made this to-do can change it. You can tick it off, or say it is not for you.';

export const unreadableDue = (words: string) =>
  `I could not read the day and time from "${words.slice(0, 80)}".`;
const unreadableRepeat = (words: string) =>
  `I could not read how often from "${words.slice(0, 80)}". Say it like "every day", "every Monday" or "every month".`;

const zoneOf = (opts: TodoWriteOptions) => (isValidTimeZone(opts.zone) ? opts.zone : FALLBACK_ZONE);

function readPriority(value: string): string | null {
  const said = value.trim().toLowerCase();
  // Models say "medium"; the list has no such word.
  const p = said === 'medium' ? 'normal' : said || 'normal';
  return (PRIORITY_OPTIONS as readonly string[]).includes(p) ? p : null;
}

interface When {
  due: { day: string; time: string | null } | null;
  reminder: boolean;
  rule: RepeatRule | null;
}

/**
 * The day, the ring and the repeat after what was said. They hang together: a
 * ring needs a time, and what repeats needs a day to repeat from.
 */
function nextWhen(
  was: When,
  said: Pick<TodoFields, 'due' | 'reminder' | 'repeats'>,
  opts: { zone: string; now: Date }
): When | PlannerRefusal {
  const today = todayIn(opts.zone, opts.now);
  const often = said.repeats?.trim() ?? '';
  const chosen = often ? readRepeat(often) : null;
  if (often && !chosen) {
    return refuse('unreadable', unreadableRepeat(often));
  }
  let rule = said.repeats === undefined ? was.rule : chosen;
  let due = was.due;
  let reminder = said.reminder ?? was.reminder;
  let read: ReadDue | null = null;
  if (said.due !== undefined) {
    const words = said.due?.trim() ?? '';
    if (words) {
      // "At 10" is ten on its own day, unless that day is over.
      const onDay = was.due && was.due.day >= today ? was.due.day : null;
      read = readDue(words, { ...opts, rule, onDay });
      if (!read) {
        return refuse('unreadable', unreadableDue(words));
      }
      due = { day: read.day, time: read.time };
      rule = said.repeats === undefined ? (read.rule ?? rule) : rule;
    } else {
      if (chosen) {
        return refuse('invalid', 'What repeats needs a day to start on.');
      }
      due = null;
      rule = null;
      reminder = said.reminder ?? false;
    }
  } else if (chosen) {
    due = { day: firstDay(chosen, due?.day ?? today), time: due?.time ?? null };
  }
  if (reminder && !due) {
    return refuse('invalid', 'Say when to remind you: a day, or a day and a time.');
  }
  if (reminder && due && !due.time) {
    due = { ...due, time: REMINDER_TIME };
  }
  if (rule && due) {
    const moved = due.day !== was.due?.day;
    // A weekly one keeps its weekdays when this week's is put off; a monthly
    // or yearly one falls on the day it is moved to.
    if (chosen || read?.rule || (moved && rule.freq !== 'WEEKLY')) {
      rule = anchored(rule, due.day);
    }
  }
  return { due, reminder, rule };
}

const whenOf = (row: TodoRow, zone: string): When => {
  const due = knownDue(row.due_date as string | null);
  return {
    due: due ? duePartsOf(due, row.due_has_time as boolean | null, zone) : null,
    reminder: row.is_reminder === true,
    rule: typeof row.repeat_rule === 'string' ? parseRule(row.repeat_rule) : null,
  };
};

const PAST_REMINDER = 'That time has already passed, so nothing would ring. Say a later one.';

/** The columns a day, a ring and a repeat are stored in. */
function whenColumns(next: When, was: When, rung: boolean, opts: { zone: string; now: Date }) {
  const due = next.due ? dueAt(next.due.day, next.due.time, opts.zone) : null;
  const ahead = due !== null && Date.parse(due) > opts.now.getTime();
  if (next.reminder && !was.reminder && !ahead && !rung) {
    return refuse('invalid', PAST_REMINDER);
  }
  return {
    due_date: due,
    due_has_time: next.due ? next.due.time !== null : null,
    is_reminder: next.reminder,
    repeat_rule: next.rule ? ruleText(next.rule) : null,
    // One that has rung stays marked as rung (reminders.ts), so moved to a
    // later time it would never ring again.
    ...(ahead ? { reminded_at: null } : {}),
  };
}

export async function addTodo(
  supabase: AnySupabaseClient,
  userId: string,
  fields: TodoFields & { attachments?: TaskAttachment[] },
  opts: TodoWriteOptions = {}
): Promise<TodoResult> {
  const now = opts.now ?? new Date();
  const clock = { zone: zoneOf(opts), now };
  // A link in the words becomes a link on the to-do; the title keeps the words.
  const line = String(fields.title ?? '').trim();
  const { rest, links } = linksIn(line);
  const title = (rest || links[0]?.label || line).slice(0, TITLE_MAX);
  if (!title) {
    return refuse('invalid', 'A to-do needs a title.');
  }
  const notes = cleanText(fields.notes, NOTES_MAX + 1);
  if (notes && notes.length > NOTES_MAX) {
    return refuse('invalid', `Notes can be up to ${NOTES_MAX} characters.`);
  }
  const priority = readPriority(fields.priority ?? '');
  if (!priority) {
    return refuse('unreadable', `A priority is one of: ${PRIORITY_OPTIONS.join(', ')}.`);
  }
  const none: When = { due: null, reminder: false, rule: null };
  const next = nextWhen(none, fields, clock);
  if ('ok' in next) {
    return next;
  }
  const when = whenColumns(next, none, false, clock);
  if ('ok' in when) {
    return when;
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.TASKS)
    .insert({
      created_by: userId,
      title,
      description: notes,
      attachments: [...taskAttachmentsOf(fields.attachments ?? []), ...links].slice(
        0,
        TASK_ATTACHMENTS_MAX
      ),
      priority,
      task_type: 'one_time',
      category: 'other',
      current_status: TASK_STATUSES.IDLE,
      ...when,
      made_by: writerId(opts.madeBy),
      words_from: leastTrusted(writerWords(opts.madeBy), opts.wordsFrom ?? 'me'),
    })
    .select(TODO_COLUMNS)
    .single();
  if (error || !data) {
    return refuse('failed', TODO_FAILED);
  }
  const todo = todoOf(data as TodoRow, { viewer: userId, ...clock });
  return {
    ok: true,
    todo,
    undo: { do: 'todo.remove', arguments: { id: todo.id } },
    already: false,
    completionId: null,
  };
}

/** The fields said, as columns, and the same fields as they were. */
function editsOf(
  row: TodoRow,
  fields: TodoFields,
  opts: TodoWriteOptions,
  clock: { zone: string; now: Date }
): { patch: TodoRow; before: TodoFields } | PlannerRefusal {
  const patch: TodoRow = {};
  const before: TodoFields = {};
  if (fields.title !== undefined) {
    const title = cleanText(fields.title, TITLE_MAX);
    if (!title) {
      return refuse('invalid', 'A to-do needs a title.');
    }
    patch.title = title;
    before.title = String(row.title ?? '');
  }
  if (fields.notes !== undefined) {
    if ((fields.notes ?? '').length > NOTES_MAX) {
      return refuse('invalid', `Notes can be up to ${NOTES_MAX} characters.`);
    }
    patch.description = cleanText(fields.notes, NOTES_MAX);
    before.notes = notesOf(row.description);
  }
  if ((patch.title || patch.description) && row.words_from) {
    patch.words_from = leastTrusted(
      readWordsFrom(row.words_from),
      leastTrusted(writerWords(opts.madeBy), opts.wordsFrom ?? 'me')
    );
  }
  if (fields.priority !== undefined) {
    const priority = readPriority(fields.priority);
    if (!priority) {
      return refuse('unreadable', `A priority is one of: ${PRIORITY_OPTIONS.join(', ')}.`);
    }
    patch.priority = priority;
    before.priority = String(row.priority ?? 'normal');
  }
  if (fields.due !== undefined || fields.reminder !== undefined || fields.repeats !== undefined) {
    const was = whenOf(row, clock.zone);
    const next = nextWhen(was, fields, clock);
    if ('ok' in next) {
      return next;
    }
    const when = whenColumns(next, was, Boolean(row.reminded_at), clock);
    if ('ok' in when) {
      return when;
    }
    Object.assign(patch, when);
    const wasDue = was.due
      ? was.due.time
        ? zonedIso(String(row.due_date), clock.zone)
        : was.due.day
      : null;
    const moved = next.due?.day !== was.due?.day || next.due?.time !== was.due?.time;
    if (fields.due !== undefined || moved) {
      before.due = wasDue;
    }
    if (fields.reminder !== undefined || next.reminder !== was.reminder) {
      before.reminder = was.reminder;
    }
    const wasRule = was.rule ? ruleText(was.rule) : null;
    if (fields.repeats !== undefined || when.repeat_rule !== wasRule) {
      before.repeats = wasRule;
    }
  }
  return { patch, before };
}

/** Write the columns to one of the person's own to-dos. */
async function writeOwn(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  patch: TodoRow
): Promise<TodoRow | null> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.TASKS)
    .update(patch)
    .eq('id', id)
    .eq('created_by', userId)
    .select(TODO_COLUMNS)
    .single();
  return error ? null : (data as TodoRow | null);
}

/**
 * Change a to-do: what it says, when it is, whether it is done, whether it is
 * on the list. Asking for what already is so is not an error.
 */
export async function changeTodo(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  change: TodoChange,
  opts: TodoWriteOptions = {}
): Promise<TodoResult> {
  const { done, removed, ...fields } = change;
  const clock = { zone: zoneOf(opts), now: opts.now ?? new Date() };
  const edits = Object.values(fields).some(v => v !== undefined);
  if (!edits && done === undefined && removed === undefined) {
    return refuse('invalid', 'Say what changes: the title, notes, date, priority or repeat.');
  }
  const found = await findTodo(supabase, userId, id);
  if (found === 'failed') {
    return refuse('failed', TODO_FAILED);
  }
  if (!found) {
    return refuse('not_found', NO_SUCH_TODO);
  }
  if (!found.mine && (edits || removed !== undefined)) {
    return refuse('not_yours', NOT_YOURS);
  }
  if (found.row.is_archived === true && removed === undefined) {
    return refuse('conflict', 'That to-do was deleted. Put it back first.');
  }

  const read = editsOf(found.row, fields, opts, clock);
  if ('ok' in read) {
    return read;
  }
  const before: TodoChange = { ...read.before };
  const patch = { ...read.patch };
  const wasRemoved = found.row.is_archived === true;
  if (removed !== undefined) {
    before.removed = wasRemoved;
    if (removed !== wasRemoved) {
      patch.is_archived = removed;
    }
  }
  let current: FoundTodo = found;
  if (Object.keys(patch).length > 0) {
    const row = await writeOwn(supabase, userId, id, patch);
    if (!row) {
      return refuse('failed', TODO_FAILED);
    }
    current = { ...found, row };
  }
  let already = Object.keys(patch).length === 0;
  let completionId: string | null = null;
  if (done !== undefined && current.row.is_archived !== true) {
    const ticked = await (done ? finishTodo : reopenTodo)(userId, current, {
      ...opts.tick,
      ...clock,
    });
    if (!ticked.ok) {
      return ticked;
    }
    before.done = !done;
    already = already && ticked.already;
    completionId = ticked.completionId;
    current = { ...current, row: ticked.row };
  }
  return {
    ok: true,
    todo: todoOf(current.row, { viewer: userId, ...clock, askedBy: current.askedBy }),
    undo: { do: 'todo.change', arguments: { id, ...before } },
    already,
    completionId,
  };
}

/** Take a to-do off the list. It can be put back: `undo` says how. */
export const removeTodo = (
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  opts: TodoWriteOptions = {}
): Promise<TodoResult> => changeTodo(supabase, userId, id, { removed: true }, opts);
