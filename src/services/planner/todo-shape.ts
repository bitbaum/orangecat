/**
 * A to-do, as every reader is handed it: the pages, the Cat, the bots and
 * programs outside. One row in, one shape out; the sentences and the page's
 * own rows are built from this. Pure.
 */
import { todayIn, type ISODate, type WallTime } from '@bitbaum/whenkit';
import { lokiAddress } from '@/config/ecosystem';
import { isValidTimeZone } from '@/utils/timezone';
import { duePartsOf } from './due';
import {
  HAND_OVER_STOPPED,
  HAND_OVER_UNANSWERED,
  turnLost,
  waitOf,
  type DelegateState,
} from './hand-over-shape';
import { repeatsOf, type Repeats } from './repeat';
import { readWordsFrom, type WordsFrom } from './result';
import { taskAttachmentsOf, type TaskAttachment } from './task-attachment-shape';
import { knownDue, zonedIso } from './when-text';

/** A task handed to a bot: who has it, and what came back. */
export interface TaskDelegate {
  assistantId: string;
  state: DelegateState;
  /** The first lines of what the bot reported, or why it could not run. */
  note: string | null;
  /** Working, but its turn has not come: the bot takes its tasks one by one. */
  queued?: true;
  /** What it asks (needs_you): the card to answer, and exactly what a yes does. */
  ask?: { id: string; sentence: string; until: string };
  /** When it was handed over, and when that ended. */
  startedAt?: string | null;
  endedAt?: string | null;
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
  'delegate_assistant_id, delegate_state, delegate_note, delegate_turn_at, delegate_waits, ' +
  'delegated_at, delegate_ended_at, loki_state, loki_project, loki_url, loki_note, updated_at';

const DELEGATE_STATES: readonly DelegateState[] = ['working', 'needs_you', 'reported', 'failed'];

/**
 * How a task that is with a bot stands now. A turn that was lost and a question
 * nobody answered in time read as stopped from the minute they are, not from
 * when the job next comes round. Pure.
 */
export function delegateOf(t: TodoRow, now: Date = new Date()): TaskDelegate | null {
  const state = DELEGATE_STATES.find(s => s === t.delegate_state);
  if (typeof t.delegate_assistant_id !== 'string' || !state) {
    return null;
  }
  const assistantId = t.delegate_assistant_id;
  const note = typeof t.delegate_note === 'string' ? t.delegate_note : null;
  if (state === 'working') {
    if (turnLost(t.delegate_turn_at, now)) {
      return { assistantId, state: 'failed', note: HAND_OVER_STOPPED };
    }
    const queued = t.delegate_turn_at === null && t.delegate_waits === null;
    return { assistantId, state, note, ...(queued ? { queued: true as const } : {}) };
  }
  if (state === 'needs_you') {
    const waits = waitOf(t.delegate_waits);
    return waits?.kind === 'yes' && Date.parse(waits.until) > now.getTime()
      ? {
          assistantId,
          state,
          note,
          ask: { id: waits.action, sentence: waits.sentence, until: waits.until },
        }
      : { assistantId, state: 'failed', note: HAND_OVER_UNANSWERED };
  }
  return { assistantId, state, note };
}

/** The same, with when it began and ended. Pure. */
function botOf(row: TodoRow, now: Date): TaskDelegate | null {
  const bot = delegateOf(row, now);
  return bot && { ...bot, startedAt: text(row.delegated_at), endedAt: text(row.delegate_ended_at) };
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
    // What a bot asks and reports is for the person who handed it over.
    bot: mine ? botOf(row, opts.now) : null,
    loki: mine ? lokiOf(row) : null,
    attachments: taskAttachmentsOf(row.attachments),
    updated_at: text(row.updated_at),
  };
}
