/**
 * A calendar entry, as every reader is handed it: the pages, the Cat, the
 * bots and programs outside. One row in, one shape out. Pure.
 *
 * How it is stored: a whole day is the midnight it begins at, on the clock it
 * was written in (`zone`), and its end is the midnight of its LAST day. One
 * that repeats is one row: the first time it happens, and the rule.
 */
import { addDays, daysBetween, type ISODate, type WallTime } from '@bitbaum/whenkit';
import { instantToWallTime, isValidTimeZone, wallTimeToUtc } from '@/utils/timezone';
import { daysOf, parseRule, repeatsOf, type RepeatRule, type Repeats } from './repeat';
import { readWordsFrom, type WordsFrom } from './result';
import type { AgendaItem } from './calendar';
import { zonedIso } from './when-text';

export interface EntryRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location?: string | null;
  notes?: string | null;
  made_by?: string | null;
  repeat_rule?: string | null;
  zone?: string | null;
  words_from?: string | null;
  /** Days a repeating one leaves out, on its own clock. */
  skipped?: ISODate[] | null;
  updated_at?: string | null;
}

export const ENTRY_COLUMNS =
  'id, title, starts_at, ends_at, all_day, location, notes, made_by, repeat_rule, zone, words_from, skipped, updated_at';

/** Something at a time, wherever it lives. */
export interface CalendarEntry {
  /** Null for what lives elsewhere and has no id here. */
  id: string | null;
  source: AgendaItem['source'];
  title: string;
  /** Whose words the title, place and notes are, the least trusted of them. */
  text_from: WordsFrom;
  /** With the zone's offset; a plain day when it is a whole day. */
  start: string;
  /** For a whole day, its last day. */
  end: string | null;
  all_day: boolean;
  where: string | null;
  notes: string | null;
  repeats: Repeats | null;
  /** 'me', 'cat', or the id of the bot or program that wrote it; null for what is not ours. */
  made_by: string | null;
  /** The name of a linked calendar ("Work"). */
  calendar: string | null;
  /** False: it lives somewhere else and is changed there. */
  editable: boolean;
  /** The page that acts on it: a booking, an event. */
  href: string | null;
  updated_at: string | null;
}

const known = (zone: string | null | undefined) => (isValidTimeZone(zone) ? zone : null);
/** The clock an entry is on: its own, else the reader's. */
export const entryZone = (row: Pick<EntryRow, 'zone'>, reader: string | null | undefined) =>
  known(row.zone) ?? known(reader) ?? 'UTC';

/** An entry as days and wall times, which is what moving and repeating work on. */
export interface EntryTimes {
  zone: string;
  day: ISODate;
  /** Null for a whole day. */
  time: WallTime | null;
  /** How many days after the first the last one is; whole days only. */
  moreDays: number;
  /** How long it lasts, or null when no end was said; timed ones only. */
  lengthMs: number | null;
  rule: RepeatRule | null;
}

/** Pure. */
export function timesOf(row: EntryRow, reader: string | null | undefined): EntryTimes {
  const zone = entryZone(row, reader);
  const wall = (iso: string) => instantToWallTime(new Date(iso).toISOString(), zone);
  const [day = '', time = ''] = wall(row.starts_at).split('T');
  const length = row.ends_at ? Date.parse(row.ends_at) - Date.parse(row.starts_at) : null;
  return {
    zone,
    day,
    time: row.all_day ? null : time,
    moreDays:
      row.all_day && row.ends_at
        ? Math.max(0, daysBetween(day, wall(row.ends_at).slice(0, 10)))
        : 0,
    lengthMs: !row.all_day && length !== null && length >= 0 ? length : null,
    rule: row.repeat_rule ? parseRule(row.repeat_rule) : null,
  };
}

/** The instants an entry on this day is stored at. Pure. */
export function instantsOf(
  t: EntryTimes,
  day: ISODate = t.day
): { start: string; end: string | null } {
  const at = (d: ISODate, time: string) => wallTimeToUtc(`${d}T${time}`, t.zone) as string;
  if (t.time === null) {
    return {
      start: at(day, '00:00'),
      end: t.moreDays > 0 ? at(addDays(day, t.moreDays), '00:00') : null,
    };
  }
  const start = at(day, t.time);
  return {
    start,
    end: t.lengthMs === null ? null : new Date(Date.parse(start) + t.lengthMs).toISOString(),
  };
}

/** One time an entry happens, as an agenda shows it. */
function itemOf(row: EntryRow, t: EntryTimes, day: ISODate): AgendaItem {
  const { start, end } = instantsOf(t, day);
  const repeats = repeatsOf(row.repeat_rule);
  return {
    source: 'calendar',
    id: row.id,
    title: row.title,
    start: t.time === null ? day : start,
    end: t.time === null ? (t.moreDays > 0 ? addDays(day, t.moreDays) : null) : end,
    allDay: t.time === null,
    location: row.location ?? null,
    notes: row.notes ?? null,
    madeBy: row.made_by ?? undefined,
    ...(repeats ? { repeats } : {}),
    wordsFrom: readWordsFrom(row.words_from),
    updatedAt: row.updated_at ?? null,
  };
}

const DAY_MS = 86_400_000;

/** Every time the entry happens that touches the span. Pure. */
export function itemsWithin(
  row: EntryRow,
  from: Date,
  until: Date,
  reader: string | null
): AgendaItem[] {
  const t = timesOf(row, reader);
  const spanDays = t.time === null ? t.moreDays + 1 : Math.ceil((t.lengthMs ?? 0) / DAY_MS) + 1;
  const dayOf = (at: Date) => instantToWallTime(at.toISOString(), t.zone).slice(0, 10);
  const days = t.rule
    ? daysOf(t.rule, t.day, addDays(dayOf(from), -spanDays), dayOf(until))
    : [t.day];
  return days
    .filter(day => !row.skipped?.includes(day))
    .filter(day => {
      const start = Date.parse(instantsOf(t, day).start);
      const end =
        t.time === null
          ? Date.parse(instantsOf({ ...t, moreDays: 0 }, addDays(day, t.moreDays + 1)).start)
          : start + (t.lengthMs ?? 0);
      const over = t.time === null ? end <= from.getTime() : end < from.getTime();
      return !over && start < until.getTime();
    })
    .map(day => itemOf(row, t, day));
}

/**
 * The day a repeating entry starts on when it is seen on `seen`, the reader's
 * day: another one when it runs past midnight or the clocks differ. Null when
 * nothing of it is on that day. Pure.
 */
export function startDayOn(row: EntryRow, seen: ISODate, reader: string): ISODate | null {
  const t = timesOf(row, reader);
  if (!t.rule) {
    return null;
  }
  const dayFor = (iso: string) =>
    instantToWallTime(new Date(iso).toISOString(), reader).slice(0, 10);
  const more = t.time === null ? t.moreDays : Math.ceil((t.lengthMs ?? 0) / DAY_MS);
  const days = daysOf(t.rule, t.day, addDays(seen, -more - 1), addDays(seen, 1)).filter(day => {
    const { start, end } = instantsOf(t, day);
    const first = t.time === null ? day : dayFor(start);
    const last = t.time === null ? addDays(day, t.moreDays) : dayFor(end ?? start);
    return !row.skipped?.includes(day) && first <= seen && seen <= last;
  });
  return days.pop() ?? null;
}

/** What an agenda holds, in the shape programs outside read. Pure. */
export function entryOfItem(item: AgendaItem, zone: string | null): CalendarEntry {
  const at = (iso: string) => (iso.length === 10 ? iso : zonedIso(iso, zone));
  const own = item.source === 'calendar';
  return {
    id: item.id ?? null,
    source: item.source,
    title: item.title,
    text_from: own ? readWordsFrom(item.wordsFrom) : 'others',
    start: item.allDay ? at(item.start).slice(0, 10) : at(item.start),
    end: item.allDay ? at(item.end ?? item.start).slice(0, 10) : item.end ? at(item.end) : null,
    all_day: item.allDay,
    where: item.location ?? null,
    notes: item.notes ?? null,
    repeats: item.repeats ?? null,
    made_by: own ? (item.madeBy ?? 'me') : null,
    calendar: item.calendarName ?? null,
    editable: own,
    href: item.href ?? null,
    updated_at: item.updatedAt ?? null,
  };
}

/** One own row; a repeating one as the first time it happens. Pure. */
export function entryOf(row: EntryRow, zone: string | null): CalendarEntry {
  const t = timesOf(row, zone);
  return entryOfItem(itemOf(row, t, t.day), known(zone) ?? t.zone);
}
