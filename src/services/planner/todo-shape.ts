/**
 * A to-do, as every reader is handed it: the pages, the Cat, the bots and
 * programs outside. One row in, one shape out; the sentences and the page's
 * own rows are built from this. Pure.
 */
import { todayIn, type ISODate, type WallTime } from '@bitbaum/whenkit';
import { lokiAddress } from '@/config/ecosystem';
import { isValidTimeZone } from '@/utils/timezone';
import { duePartsOf } from './due';
import { repeatsOf, type Repeats } from './repeat';
import { readWordsFrom, type WordsFrom } from './result';
import { taskAttachmentsOf, type TaskAttachment } from './task-attachment-shape';
import { knownDue, zonedIso } from './when-text';

/** A task handed to a bot: who has it, and what came back. */
export interface TaskDelegate {
  assistantId: string;
  state: 'working' | 'reported' | 'failed';
  /** The first lines of what the bot reported, or why it could not run. */
  note: string | null;
  /** Working, but its turn has not come: the bot takes its tasks one by one. */
  queued?: true;
}

/** How a to-do that was sent to Loki stands there (migration 20261224172000). */
export const TODO_LOKI_STATES = [
  'waiting',
  'working',
  'needs_you',
  'done',
  'failed',
  'stopped',
] as const;
export type TodoLokiState = (typeof TODO_LOKI_STATES)[number];

export interface TodoLoki {
  state: TodoLokiState;
  /** The project's name in Loki. */
  project: string | null;
  /** Where in Loki to look. */
  url: string | null;
  /** Loki's last sentence about it. */
  note: string | null;
}

/** Who asked, on a to-do somebody else made. */
export interface TodoAsk {
  /** The person who asked. */
  id: string;
  name: string;
  message: string | null;
  /** False until they said "Accept". */
  accepted: boolean;
}

export interface Todo {
  id: string;
  title: string;
  /** Whose words the title and notes are, the least trusted of them. */
  text_from: WordsFrom;
  notes: string | null;
  /** With the zone's offset; the day's last minute when no time was named. */
  due: string | null;
  /** False: only a day was named, so no clock time is shown. */
  due_has_time: boolean;
  /** The same as a day and a time on the person's clock. */
  due_day: ISODate | null;
  due_time: WallTime | null;
  overdue: boolean;
  priority: string;
  /** It rings at `due`. */
  reminder: boolean;
  repeats: Repeats | null;
  done: boolean;
  done_at: string | null;
  /** Taken off the list; it can be put back. */
  removed: boolean;
  /** 'me', 'cat', or the id of the bot or program that wrote it; null = not known. */
  made_by: string | null;
  /** False for one somebody else made: it can be ticked off, not changed. */
  editable: boolean;
  /** Set when somebody else asked this person to do it. */
  asked_by: TodoAsk | null;
  bot: TaskDelegate | null;
  /** Set when it was sent to Loki. */
  loki: TodoLoki | null;
  attachments: TaskAttachment[];
  /** Changes with every change, for a program that asks "anything new?". */
  updated_at: string | null;
}

export type TodoRow = Record<string, unknown>;

export const TODO_COLUMNS =
  'id, created_by, title, description, due_date, due_has_time, priority, is_reminder, reminded_at, ' +
  'repeat_rule, is_completed, completed_at, is_archived, made_by, words_from, attachments, ' +
  'delegate_assistant_id, delegate_state, delegate_note, loki_state, loki_project, loki_url, ' +
  'loki_note, updated_at';

/** Pure. */
export function delegateOf(t: TodoRow): TaskDelegate | null {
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

/** Pure. */
export function lokiOf(t: TodoRow): TodoLoki | null {
  const state = TODO_LOKI_STATES.find(s => s === t.loki_state);
  return state
    ? {
        state,
        project: text(t.loki_project),
        url: lokiAddress(t.loki_url),
        note: text(t.loki_note),
      }
    : null;
}

/** What the Cat wrote into the notes of a reminder until 2026-12-24. */
const REMINDER_LINE = 'Reminder set by My Cat';

/** The notes a person wrote, without the line the Cat used to add. Pure. */
export function notesOf(description: unknown): string | null {
  if (typeof description !== 'string') {
    return null;
  }
  const lines = description.split('\n');
  if (lines[0]?.trim() !== REMINDER_LINE) {
    return description.trim() ? description : null;
  }
  return (
    lines
      .slice(1)
      .join('\n')
      .replace(/^Notes:\s*/i, '')
      .trim() || null
  );
}

const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** One row as the person `viewer` is handed it. Pure. */
export function todoOf(
  row: TodoRow,
  opts: { viewer: string; zone: string | null; now: Date; askedBy?: TodoAsk | null }
): Todo {
  const zone = isValidTimeZone(opts.zone) ? opts.zone : 'UTC';
  const due = knownDue(text(row.due_date));
  const parts = due ? duePartsOf(due, row.due_has_time as boolean | null | undefined, zone) : null;
  const mine = row.created_by === opts.viewer;
  const done = row.is_completed === true;
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    // Another person's words are theirs, whoever typed them for them.
    text_from: mine ? readWordsFrom(row.words_from) : 'others',
    notes: notesOf(row.description),
    due: due ? zonedIso(due, zone) : null,
    due_has_time: Boolean(parts?.time),
    due_day: parts?.day ?? null,
    due_time: parts?.time ?? null,
    overdue:
      !done &&
      parts !== null &&
      (parts.time
        ? Date.parse(due as string) < opts.now.getTime()
        : parts.day < todayIn(zone, opts.now)),
    priority: String(row.priority ?? 'normal'),
    reminder: row.is_reminder === true,
    repeats: repeatsOf(text(row.repeat_rule)),
    done,
    done_at: done && text(row.completed_at) ? zonedIso(String(row.completed_at), zone) : null,
    removed: row.is_archived === true,
    made_by: text(row.made_by),
    editable: mine,
    asked_by: mine ? null : (opts.askedBy ?? null),
    bot: delegateOf(row),
    loki: mine ? lokiOf(row) : null,
    attachments: taskAttachmentsOf(row.attachments),
    updated_at: text(row.updated_at),
  };
}
