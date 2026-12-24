/**
 * Writing a person's own calendar entries. Every caller comes here: the pages
 * through the routes, the Cat, the bots, and programs outside. Each write
 * answers with the entry as it is now and the call that takes it back.
 *
 * One that repeats is one entry. Changing or removing it changes or removes
 * all of its days, past ones too, and every screen and sentence says so. A
 * single day can be left out (`skip`).
 */
import { addDays, daysBetween, todayIn, type ISODate, type WallTime } from '@bitbaum/whenkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { isValidTimeZone } from '@/utils/timezone';
import { recentTwin } from './calendar-twin';
import { readDue } from './due';
import { findEntryRow } from './entry-read';
import {
  ENTRY_COLUMNS,
  entryOf,
  instantsOf,
  startDayOn,
  timesOf,
  type CalendarEntry,
  type EntryRow,
  type EntryTimes,
} from './entry-shape';
import { anchored, daysOf, firstDay, moveSeries, readRepeat, ruleText } from './repeat';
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
import { parseReminderDate } from './when';
import { zonedIso } from './when-text';

/** What can be said about an entry. Leave a field out to leave it as it is. */
export interface EntryFields {
  title?: string;
  /** A day (a whole day), a time, or words ("Friday at 9"). */
  start?: string;
  /** For a whole day, its last day. null or '' = no end. */
  end?: string | null;
  /** How long, instead of an end. */
  minutes?: number | null;
  all_day?: boolean;
  where?: string | null;
  notes?: string | null;
  /** A rule or words ("every Monday"); null or '' = once. */
  repeats?: string | null;
  /** One more day a repeating one leaves out, as the reader sees it. Changes only. */
  skip?: ISODate;
  /** Every day it leaves out, on its own clock: how leaving one out is taken back. */
  skipped?: ISODate[];
}

export interface EntryWriteOptions {
  /** The clock the times are said in. */
  zone?: string | null;
  now?: Date;
  /** Who writes: 'me', 'cat', or the id of a bot or a program. */
  madeBy?: string | null;
  /** Whose words these are, when they are not the writer's own. */
  wordsFrom?: WordsFrom;
}

export type EntryResult =
  | {
      ok: true;
      entry: CalendarEntry;
      /** Null when nothing was written: there is nothing to take back. */
      undo: UndoCall | null;
      /** True when the same entry was there already and nothing was added. */
      already: boolean;
    }
  | PlannerRefusal;

const DAY_MINUTES = 24 * 60;
const YEAR_AND_A_DAY = 367;
/** How far a whole-day entry may stretch. */
const MORE_DAYS_MAX = 366;
/** Days one entry may leave out; the table refuses more. */
export const SKIPPED_MAX = 400;

export const NO_SUCH_ENTRY = 'No such entry in your calendar.';
export const NO_START = 'A calendar entry needs a day, or a day and a time.';
const FAILED = 'Your calendar could not be changed just now. Try again.';
const BACKWARDS = 'It cannot end before it starts.';

const unreadable = (words: string) =>
  refuse('unreadable', `I could not read the day and time from "${words.slice(0, 80)}".`);

interface Clock {
  zone: string;
  now: Date;
}
const clockOf = (opts: EntryWriteOptions): Clock => ({
  zone: isValidTimeZone(opts.zone) ? opts.zone : 'UTC',
  now: opts.now ?? new Date(),
});

const lengthOf = (minutes: unknown): number | null => {
  const n = Math.round(Number(minutes ?? NaN));
  return n >= 5 && n <= DAY_MINUTES ? n * 60_000 : null;
};

/** How long it is from the start that was said to the end that was said. */
function readEnd(
  fields: EntryFields,
  start: { day: ISODate; time: WallTime | null },
  clock: Clock,
  kept: Pick<EntryTimes, 'moreDays' | 'lengthMs'>
): Pick<EntryTimes, 'moreDays' | 'lengthMs'> | PlannerRefusal {
  const words = fields.end?.trim() ?? '';
  if (start.time === null) {
    if (!words) {
      return { moreDays: fields.end === undefined ? kept.moreDays : 0, lengthMs: null };
    }
    const last = readDue(words, { ...clock, onDay: start.day });
    if (!last) {
      return unreadable(words);
    }
    const moreDays = daysBetween(start.day, last.day);
    return moreDays < 0
      ? refuse('invalid', BACKWARDS)
      : moreDays > MORE_DAYS_MAX
        ? refuse('invalid', 'An entry can last a year at most.')
        : { moreDays, lengthMs: null };
  }
  if (!words) {
    const said = lengthOf(fields.minutes);
    return { moreDays: 0, lengthMs: said ?? (fields.end === undefined ? kept.lengthMs : null) };
  }
  const from = instantsOf({ ...kept, ...clock, ...start, rule: null }).start;
  // "11:00" as an end is the eleven o'clock after it starts.
  const end = parseReminderDate(words, { ...clock, dayAt: '00:00', after: new Date(from) });
  if (!end) {
    return unreadable(words);
  }
  const lengthMs = Date.parse(end) - Date.parse(from);
  return lengthMs < 0
    ? refuse('invalid', BACKWARDS)
    : lengthMs > MORE_DAYS_MAX * DAY_MINUTES * 60_000
      ? refuse('invalid', 'An entry can last a year at most.')
      : { moreDays: 0, lengthMs };
}

/** The columns a time is stored in. */
function timeColumns(t: EntryTimes) {
  const { start, end } = instantsOf(t);
  return {
    starts_at: start,
    ends_at: end,
    all_day: t.time === null,
    zone: t.zone,
    repeat_rule: t.rule ? ruleText(t.rule) : null,
  };
}

const NONE = { moreDays: 0, lengthMs: null };

/** The day, time, length and repeat of a new entry. */
function newTimes(fields: EntryFields, clock: Clock): EntryTimes | PlannerRefusal {
  const often = fields.repeats?.trim() ?? '';
  const chosen = often ? readRepeat(often) : null;
  if (often && !chosen) {
    return refuse('unreadable', `I could not read how often from "${often.slice(0, 80)}".`);
  }
  const words = fields.start?.trim() ?? '';
  if (!words) {
    return refuse('invalid', NO_START);
  }
  const read = readDue(words, { ...clock, rule: chosen, exact: true });
  if (!read) {
    return unreadable(words);
  }
  const time = fields.all_day === true ? null : read.time;
  if (fields.all_day === false && time === null) {
    return refuse('invalid', 'Say a time, or make it a whole day.');
  }
  const length = readEnd(fields, { day: read.day, time }, clock, NONE);
  if ('ok' in length) {
    return length;
  }
  const rule = chosen ?? read.rule;
  const day = rule ? firstDay(rule, read.day) : read.day;
  return { zone: clock.zone, day, time, ...length, rule: rule && anchored(rule, day) };
}

/** Put something in the person's calendar. */
export async function addEntry(
  supabase: AnySupabaseClient,
  userId: string,
  fields: EntryFields,
  opts: EntryWriteOptions = {}
): Promise<EntryResult> {
  const clock = clockOf(opts);
  const title = cleanText(fields.title, 200);
  if (!title) {
    return refuse('invalid', 'A calendar entry needs a title.');
  }
  const times = newTimes(fields, clock);
  if ('ok' in times) {
    return times;
  }
  const columns = timeColumns(times);
  const answer = (row: EntryRow, already: boolean): EntryResult => ({
    ok: true,
    entry: entryOf(row, clock.zone),
    undo: already ? null : { do: 'entry.remove', arguments: { id: row.id } },
    already,
  });
  // The Cat's code and the model both hold calendar_add: the same entry
  // asked for twice in one turn is one entry, not two.
  const twin = await recentTwin(supabase, userId, title, columns.starts_at);
  if (twin) {
    return answer(twin, true);
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .insert({
      user_id: userId,
      title,
      ...columns,
      location: cleanText(fields.where, 300),
      notes: cleanText(fields.notes, 2000),
      ...(fields.skipped?.length && times.rule ? { skipped: fields.skipped } : {}),
      made_by: writerId(opts.madeBy),
      words_from: leastTrusted(writerWords(opts.madeBy), opts.wordsFrom ?? 'me'),
    })
    .select(ENTRY_COLUMNS)
    .single();
  return error || !data ? refuse('failed', FAILED) : answer(data as EntryRow, false);
}

/** The times after what was said about them. */
function changedTimes(
  was: EntryTimes,
  fields: EntryFields,
  clock: Clock
): EntryTimes | PlannerRefusal {
  const often = fields.repeats?.trim() ?? '';
  const chosen = often ? readRepeat(often) : null;
  if (often && !chosen) {
    return refuse('unreadable', `I could not read how often from "${often.slice(0, 80)}".`);
  }
  const words = fields.start?.trim() ?? '';
  // Said times are on the person's clock now; an entry not moved stays on its own.
  const zone = words ? clock.zone : was.zone;
  const here: Clock = { zone, now: clock.now };
  let { day, time } = was;
  if (words) {
    const read = readDue(words, { ...here, onDay: was.day, exact: true });
    if (!read) {
      return unreadable(words);
    }
    day = read.day;
    // A day alone makes it a whole day, as when it was added.
    time = read.time;
  } else if (was.rule && fields.end) {
    // An end said for one of its days, seen on the screen: count from that day.
    const last = readDue(fields.end, { ...here, onDay: was.day, exact: true });
    const seen = last && daysOf(was.rule, was.day, addDays(last.day, -YEAR_AND_A_DAY), last.day);
    day = seen?.pop() ?? was.day;
  }
  if (fields.all_day === true) {
    time = null;
  } else if (fields.all_day === false && time === null) {
    return refuse('invalid', 'Say a time, or make it a whole day.');
  }
  const length = readEnd(fields, { day, time }, here, was);
  if ('ok' in length) {
    return length;
  }
  if (chosen) {
    const first = firstDay(chosen, words ? day : was.day);
    return { zone, day: first, time, ...length, rule: anchored(chosen, first) };
  }
  if (!was.rule) {
    return { zone, day, time, ...length, rule: null };
  }
  if (fields.repeats !== undefined) {
    // It stops repeating: what stays is the day said, else the next one to come.
    const today = todayIn(zone, clock.now);
    const next = daysOf(was.rule, was.day, today, addDays(today, 5 * YEAR_AND_A_DAY), 1)[0];
    return { zone, day: words ? day : (next ?? was.day), time, ...length, rule: null };
  }
  const moved = words ? moveSeries(was.rule, was.day, day) : { start: was.day, rule: was.rule };
  return { zone, day: moved.start, time, ...length, rule: moved.rule };
}

/** What adding or changing takes to have these times again. */
function saidTimes(row: EntryRow, t: EntryTimes): EntryFields {
  const entry = entryOf(row, t.zone);
  return {
    start: t.time === null ? t.day : zonedIso(row.starts_at, t.zone),
    end: t.time === null ? (t.moreDays > 0 ? entry.end : null) : entry.end,
    ...(t.rule ? { repeats: ruleText(t.rule) } : {}),
  };
}

/** The days left out after a change, and what they were; null when that stays as it is. */
function changedSkips(
  row: EntryRow,
  fields: EntryFields,
  was: EntryTimes,
  next: EntryTimes,
  reader: string
): ISODate[] | null | PlannerRefusal {
  const now = row.skipped ?? [];
  if (fields.skipped) {
    return next.rule ? fields.skipped : [];
  }
  if (fields.skip !== undefined) {
    const day = startDayOn(row, fields.skip, reader);
    return !was.rule
      ? refuse('invalid', 'It happens only once. Remove the entry instead.')
      : !day
        ? refuse('invalid', 'It does not happen on that day.')
        : now.length >= SKIPPED_MAX
          ? refuse('invalid', 'Too many of its days are left out already.')
          : [...now, day].sort();
  }
  if (!now.length) {
    return null;
  }
  if (!next.rule) {
    return [];
  }
  // Moved from Monday to Tuesday, the days it leaves out are Tuesdays too.
  const by = fields.repeats === undefined ? daysBetween(was.day, next.day) : 0;
  return by ? now.map(day => addDays(day, by)) : null;
}

/** Change one own entry. A new start alone keeps how long it lasts. */
export async function changeEntry(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  fields: EntryFields,
  opts: EntryWriteOptions = {}
): Promise<EntryResult> {
  const clock = clockOf(opts);
  if (Object.values(fields).every(v => v === undefined)) {
    return refuse('invalid', 'Say what changes: a new start, end, length, title or place.');
  }
  const row = await findEntryRow(supabase, userId, id);
  if (row === 'failed') {
    return refuse('failed', FAILED);
  }
  if (!row) {
    return refuse('not_found', NO_SUCH_ENTRY);
  }
  const patch: Record<string, unknown> = {};
  const before: EntryFields & { zone?: string } = {};
  if (fields.title !== undefined) {
    const title = cleanText(fields.title, 200);
    if (!title) {
      return refuse('invalid', 'A calendar entry needs a title.');
    }
    patch.title = title;
    before.title = row.title;
  }
  if (fields.where !== undefined) {
    patch.location = cleanText(fields.where, 300);
    before.where = row.location ?? null;
  }
  if (fields.notes !== undefined) {
    patch.notes = cleanText(fields.notes, 2000);
    before.notes = row.notes ?? null;
  }
  if ((patch.title || patch.location || patch.notes) && row.words_from) {
    patch.words_from = leastTrusted(
      readWordsFrom(row.words_from),
      leastTrusted(writerWords(opts.madeBy), opts.wordsFrom ?? 'me')
    );
  }
  const { start, end, minutes, all_day, repeats } = fields;
  const was = timesOf(row, clock.zone);
  let times = was;
  if (
    [start, end, minutes, all_day, repeats].some(v => v !== undefined && v !== null) ||
    end === null ||
    repeats === null
  ) {
    const next = changedTimes(was, fields, clock);
    if ('ok' in next) {
      return next;
    }
    times = next;
    Object.assign(patch, timeColumns(next));
    // With its clock: a whole day is the midnight of the place it was written in.
    Object.assign(before, saidTimes(row, was), { zone: was.zone });
    if (next.rule && !was.rule) {
      before.repeats = null;
    }
  }
  const skipped = changedSkips(row, fields, was, times, clock.zone);
  if (skipped && !Array.isArray(skipped)) {
    return skipped;
  }
  if (skipped) {
    patch.skipped = skipped.length ? skipped : null;
    before.skipped = row.skipped ?? [];
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .update(patch)
    .eq('id', row.id)
    .eq('user_id', userId)
    .select(ENTRY_COLUMNS);
  const changed = !error && Array.isArray(data) ? (data[0] as EntryRow | undefined) : undefined;
  return changed
    ? {
        ok: true,
        entry: entryOf(changed, clock.zone),
        undo: { do: 'entry.change', arguments: { id: row.id, ...before } },
        already: false,
      }
    : refuse('failed', FAILED);
}

/** Everything an entry had, as the call that puts it back takes it. */
function putBack(row: EntryRow, reader: string): Record<string, unknown> {
  const t = timesOf(row, reader);
  const all: Record<string, unknown> = {
    title: row.title,
    ...saidTimes(row, t),
    where: row.location,
    notes: row.notes,
    skipped: row.skipped,
    zone: t.zone,
    made_by: row.made_by,
    text_from: row.words_from ?? 'others',
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null && v !== undefined));
}

/** Take an own entry out. The answer is the whole entry, so it can be put back. */
export async function removeEntry(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  opts: EntryWriteOptions = {}
): Promise<EntryResult> {
  const clock = clockOf(opts);
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select(ENTRY_COLUMNS);
  if (error && error.code !== '22P02') {
    return refuse('failed', FAILED);
  }
  const row = Array.isArray(data) ? (data[0] as EntryRow | undefined) : undefined;
  return row
    ? {
        ok: true,
        entry: entryOf(row, clock.zone),
        undo: { do: 'entry.add', arguments: putBack(row, clock.zone) },
        already: false,
      }
    : refuse('not_found', NO_SUCH_ENTRY);
}
