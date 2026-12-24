/**
 * When a to-do is due: a day, or a day and a time. The two are kept apart.
 * "Friday" is stored as Friday's last minute, so that lists sort and "late"
 * starts on Saturday, and `due_has_time` says that minute is nobody's choice:
 * it is never shown, and never read back as a time. Pure.
 */
import { todayIn, type ISODate, type WallTime } from '@bitbaum/whenkit';
import { instantToWallTime, isValidTimeZone, wallTimeToUtc } from '@/utils/timezone';
import { firstDay, takeRepeat, type RepeatRule } from './repeat';
import { parseReminderDate, plainWhen } from './when';
import { dayText, momentText } from './when-text';
import { FALLBACK_ZONE } from './zone';

/** The wall time a task "due that day" is stored at: the day's last minute. */
export const DUE_DAY_TIME: WallTime = '23:59';
/** When a reminder rings that was given a day and no time. */
export const REMINDER_TIME: WallTime = '09:00';

/** A day (and time) as the instant it is stored at. Pure. */
export function dueAt(day: ISODate, time: WallTime | null, zone: string | null): string | null {
  return wallTimeToUtc(`${day}T${time ?? DUE_DAY_TIME}`, isValidTimeZone(zone) ? zone : 'UTC');
}

/** A day as the instant a task due that day is stored at, in the person's zone. Pure. */
export function dueInstant(day: string, zone: string | null): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? dueAt(day, null, zone) : null;
}

/** The stored instant as a day and, only when one was chosen, a time. Pure. */
export function duePartsOf(
  iso: string,
  hasTime: boolean | null | undefined,
  zone: string | null
): { day: ISODate; time: WallTime | null } {
  const [day = '', clock = ''] = instantToWallTime(
    new Date(iso).toISOString(),
    isValidTimeZone(zone) ? zone : 'UTC'
  ).split('T');
  // Older rows do not say; there the day's last minute has to be the sign.
  return { day, time: (hasTime ?? clock !== DUE_DAY_TIME) ? clock : null };
}

/** "Fri 25 Dec 2026" or "Fri 25 Dec 2026, 09:00": what a confirmation says. Pure. */
export function dueWords(
  iso: string,
  hasTime: boolean | null | undefined,
  zone: string | null | undefined
): string {
  const known = isValidTimeZone(zone) ? zone : FALLBACK_ZONE;
  const { day, time } = duePartsOf(iso, hasTime, known);
  return time ? momentText(iso, known) : dayText(day);
}

export interface ReadDue {
  day: ISODate;
  time: WallTime | null;
  /** How often, when the words said that too ("every Monday at 9"). */
  rule: RepeatRule | null;
}

const DAY_MS = 86_400_000;
/** "in 3 days" is a day; "in 3 hours" is a time. */
const DAYS_FROM_NOW = /^in\s+\S+\s+(?:tag|day|woche|week|monat|month)/i;

/**
 * The words as a day and, if one was said, a time; null when they cannot be
 * read whole. The reader is parseReminderDate, asked twice: with two answers
 * for a day said alone, the one that differs shows that no time was said.
 */
export function readDue(
  words: string,
  opts: {
    zone: string;
    now: Date;
    /** The rule chosen beside the words, for a time said without a day. */
    rule?: RepeatRule | null;
    /** The day it already has: "at 10" is ten on that day. */
    onDay?: ISODate | null;
    /** For a calendar entry, where the day's last minute is a time like any other. */
    exact?: boolean;
  }
): ReadDue | null {
  const { zone, now } = opts;
  const said = takeRepeat(plainWhen(words));
  const rest = (said?.rest ?? plainWhen(words)).replace(/\s+/g, ' ').trim();
  const rule = said?.rule ?? null;
  const series = rule ?? opts.rule ?? null;
  const today = todayIn(zone, now);
  if (!rest) {
    return rule ? { day: firstDay(rule, today), time: null, rule } : null;
  }
  const read = (dayAt: WallTime, after: Date) =>
    parseReminderDate(rest, { zone, now, dayAt, after });
  const iso = read(DUE_DAY_TIME, now);
  if (!iso) {
    return null;
  }
  const [day = '', clock = ''] = instantToWallTime(iso, zone).split('T');
  const dayOnly =
    iso !== read('00:00', now) ||
    (clock === DUE_DAY_TIME && !opts.exact) ||
    DAYS_FROM_NOW.test(rest);
  if (dayOnly) {
    return { day, time: null, rule };
  }
  // A time with no day moves along with "after"; one with a day does not.
  const timeAlone = iso !== read(DUE_DAY_TIME, new Date(now.getTime() + 3 * DAY_MS));
  const on = !timeAlone ? day : (opts.onDay ?? (series ? firstDay(series, day) : day));
  return { day: on, time: clock, rule };
}
