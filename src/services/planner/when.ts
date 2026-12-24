/**
 * When something is due, from the words a person or a model wrote, as an
 * instant. It reads them whole or not at all: null means "ask", never a guess.
 *
 * It used to end in `new Date(when)`. The JavaScript engine reads "tomorrow
 * at 9" as 1 September 2001 and "Monday at 10" as 1 October 2001, so on
 * 2026-12-24 a person was told a reminder was set and it was stored 25 years
 * in the past. It also counted "tomorrow" in the server's zone, not theirs.
 *
 * The day and time words themselves are quick-add.ts's rules, and a date
 * with its year is calendar-ask.ts's: one reader each. What is added here is
 * what a line does not need: a part of the day ("tonight at 8"), a length of
 * time from now ("in 2 hours"), and the check that nothing was left unread.
 * Pure.
 */
import { addDays, isISODate, isWallTime, todayIn, weekday } from '@bitbaum/whenkit';
import type { ISODate, WallTime } from '@bitbaum/whenkit';
import { instantToWallTime, isValidTimeZone, wallTimeToUtc } from '@/utils/timezone';
import { explicitDay, MONTH_NAMES, WEEKDAY_WORD } from './calendar-ask';
import { readDayTime } from './quick-add';
import { FALLBACK_ZONE } from './zone';

export interface WhenOptions {
  /** The person's zone; the planner's fallback when missing or unknown. */
  zone?: string | null;
  now?: Date;
  /** The time a day said without one means. A reminder rings at nine. */
  dayAt?: WallTime;
  /** A time said without a day is the first such time after this. Default: now. */
  after?: Date;
}

const DAY_AT: WallTime = '09:00';

/** A part of the day: the time it means alone, and the hours a time said with it must fall in. */
const DAY_PARTS: ReadonlyArray<{ words: string; at: WallTime; from: number; to: number }> = [
  { words: 'morning|morgens|vormittags?|fr[uü]h', at: '09:00', from: 0, to: 12 },
  { words: 'afternoon|nachmittags?', at: '15:00', from: 12, to: 18 },
  { words: 'evening|tonight|abends?', at: '19:00', from: 17, to: 24 },
];

/** Words that join a day and a time and say nothing themselves. */
const JOINING = new Set(
  'on by until till due the this coming of in and am bis den der dem diesen diese dieser kommenden kommende'.split(
    ' '
  )
);

const whole = (inner: string, flags = 'iu') =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${inner})(?![\\p{L}\\p{N}])`, flags);

/** The same words in plain characters: models write "2026‑12‑25" with typographic hyphens. */
export function plainWhen(text: string): string {
  return text
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00A0\u202F]/g, ' ')
    .trim();
}

const ISO =
  /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::([0-5]\d(?:\.\d{1,3})?)\d{0,6})?\s?(Z|[+-]\d{2}:?\d{2})?)?$/i;

/** An ISO date or date and time; undefined when the text is not in that form at all. */
function readIso(text: string, zone: string, dayAt: WallTime): string | null | undefined {
  const m = ISO.exec(text);
  if (!m) {
    return undefined;
  }
  const [, day = '', time, seconds, offset] = m;
  if (!isISODate(day) || (time && !isWallTime(time))) {
    return null;
  }
  if (!offset) {
    return wallTimeToUtc(`${day}T${time ?? dayAt}:${seconds ?? '00'}`, zone);
  }
  const from = offset.toUpperCase().replace(/^(.\d{2})(\d{2})$/, '$1:$2');
  return wallTimeToUtc(`${day}T${time}:${seconds ?? '00'}${from}`, zone);
}

const MINUTE = 60_000;
const RELATIVE =
  /^in\s+(?:(\d{1,4})|an?|one|eine[rmn]?|(half an|einer halben))\s+(min(?:ute[ns]?|s)?|std|stunden?|h(?:(?:ou)?rs?)?|tag(?:en?)?|days?|wochen?|weeks?|monat(?:en?)?|months?)$/i;

/** The same day some months on; the 31st becomes the last day of a shorter month. */
function addMonths(day: ISODate, months: number): ISODate {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** "in 30 minutes", "in einer Stunde"; days, weeks and months keep the clock where it is. */
function readRelative(text: string, zone: string, now: Date): string | null {
  const m = RELATIVE.exec(text);
  if (!m) {
    return null;
  }
  const unit = (m[3] ?? '').toLowerCase();
  const n = m[1] ? Number(m[1]) : 1;
  if (m[2]) {
    // Half of anything but an hour is not something people plan by.
    return /^(?:h|st)/.test(unit) ? new Date(now.getTime() + 30 * MINUTE).toISOString() : null;
  }
  if (/^(?:min|h|st)/.test(unit)) {
    const each = unit.startsWith('min') ? MINUTE : 60 * MINUTE;
    return new Date(now.getTime() + n * each).toISOString();
  }
  const [today = '', clock = ''] = instantToWallTime(now.toISOString(), zone).split('T');
  const day = /^mon/.test(unit) ? addMonths(today, n) : addDays(today, /^w/.test(unit) ? n * 7 : n);
  const at = wallTimeToUtc(`${day}T${clock}`, zone);
  return at ? new Date(Date.parse(at) + (now.getTime() % MINUTE)).toISOString() : null;
}

/** The time a part of the day and a said time mean together: "tonight at 8" is 20:00. Null when they disagree. */
function timeInPart(
  time: WallTime | null,
  part: (typeof DAY_PARTS)[number],
  text: string
): WallTime | null {
  if (!time) {
    return part.at;
  }
  const hour = Number(time.slice(0, 2));
  const fits = (h: number) => h >= part.from && h < part.to;
  if (fits(hour)) {
    return time;
  }
  const later = hour + 12;
  return hour > 0 && hour < 12 && !/\d\s*am(?![\p{L}])/iu.test(text) && fits(later)
    ? `${later}${time.slice(2)}`
    : null;
}

const GERMAN_DAY = '(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch';
/** "am Morgen", "Montag Morgen", "Montagmorgen": the morning, where "morgen" alone is tomorrow. */
const MORGEN_AS_MORNING = new RegExp(
  `(?<!\\p{L})(am(?=\\s)|${GERMAN_DAY})\\s*morgen(?!\\p{L})`,
  'giu'
);
/** "Freitagabend" is a day and a part of it in one word. */
const DAY_AND_PART = new RegExp(
  `(?<!\\p{L})(${GERMAN_DAY})(fr[uü]h|vormittag|mittag|nachmittag|abend)(?!\\p{L})`,
  'giu'
);

const DAY_AND_HOUR = /^(today|tomorrow|heute|morgen)\s+(\d|1\d|2[0-3])$/i;

/**
 * Whether a second day said in the words is the first one again. A weekday
 * agrees by its name; any other day ("25.12. 1.1.") must be the very same.
 */
const sameDay = (day: ISODate, second: ISODate, words: string): boolean =>
  whole(WEEKDAY_WORD).test(words) ? weekday(second) === weekday(day) : second === day;

/** The words that are neither a day nor a time, once the joining ones are gone. */
const unread = (rest: string): string =>
  rest
    .split(/\s+/)
    .filter(w => w && !JOINING.has(w.toLowerCase()))
    .join(' ');

/**
 * The day and time in the words, or null when a word is left over, two parts
 * disagree ("Friday 26 December" when the 26th is a Saturday), or neither is there.
 */
function readWords(
  words: string,
  today: ISODate
): { day: ISODate | null; time: WallTime | null } | null {
  const text = words
    .replace(MORGEN_AS_MORNING, '$1 früh')
    .replace(DAY_AND_PART, '$1 $2')
    // A full stop after the last word; "16.11." keeps its own.
    .replace(/(?<!\d\.\d{1,2})[.!]+$/, '')
    .replace(/[(),;]/g, ' ')
    .replace(/(?<!\p{L})([ap])\.\s?m\b\.?/giu, '$1m')
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b(?:\s+of\b)?/gi, '$1')
    // "tomorrow 9": the day is said, so the number can only be the hour.
    .replace(DAY_AND_HOUR, '$1 at $2');
  // quick-add takes any word that starts like a month ("maybe 5" as 5 May).
  // In a title that costs a tap; here it would be a wrong date.
  const months = new RegExp(`^(?:${MONTH_NAMES})$`, 'i');
  const monthLike = new RegExp(`^(?:${MONTH_NAMES})`, 'i');
  if ((text.match(/\p{L}+/gu) ?? []).some(w => monthLike.test(w) && !months.test(w))) {
    return null;
  }
  // "9.10" alone is ten past nine or the ninth of October.
  if (/^\s*\d{1,2}\.\d{2}\s*$/.test(text) && !readDayTime(`${text} `, today).time) {
    return null;
  }
  const part = DAY_PARTS.find(p => whole(p.words).test(text)) ?? null;
  const dated = explicitDay(text);
  const read = readDayTime(dated?.rest ?? text, today);
  let day = dated?.day ?? read.day;
  let rest = part ? read.rest.replace(whole(part.words, 'giu'), ' ') : read.rest;
  if (dated && read.day) {
    // The reader took a second day: the weekday said beside the date.
    if (!sameDay(dated.day, read.day, dated.rest)) {
      return null;
    }
  } else if (day && unread(rest) && !/week|woche/i.test(rest)) {
    const beside = readDayTime(rest, today);
    if (!beside.day || beside.time || !sameDay(day, beside.day, rest)) {
      return null;
    }
    rest = beside.rest;
  }
  if (unread(rest)) {
    return null;
  }
  const time = part ? timeInPart(read.time, part, text) : read.time;
  if ((part && !time) || (day && !isISODate(day)) || (!day && !time)) {
    return null;
  }
  if (!day && whole('this').test(text)) {
    day = today;
  }
  return { day, time };
}

/**
 * The instant the words mean, in the person's own clock, or null when they
 * cannot be read. A time with no day is today when still ahead, else tomorrow.
 */
export function parseReminderDate(when: string, opts: WhenOptions = {}): string | null {
  const text = plainWhen(when ?? '');
  if (!text) {
    return null;
  }
  const zone = isValidTimeZone(opts.zone) ? opts.zone : FALLBACK_ZONE;
  const now = opts.now ?? new Date();
  const dayAt = opts.dayAt ?? DAY_AT;
  const iso = readIso(text, zone, dayAt);
  if (iso !== undefined) {
    return iso;
  }
  const relative = readRelative(text, zone, now);
  if (relative) {
    return relative;
  }
  const today = todayIn(zone, now);
  if (/^(?:next month|n[aä]chste[rnms]? monat)$/i.test(text)) {
    return wallTimeToUtc(`${addMonths(`${today.slice(0, 7)}-01`, 1)}T${dayAt}`, zone);
  }
  const read = readWords(text, today);
  if (!read) {
    return null;
  }
  if (read.day) {
    return wallTimeToUtc(`${read.day}T${read.time ?? dayAt}`, zone);
  }
  const after = opts.after ?? now;
  const first = todayIn(zone, after);
  const soonest = wallTimeToUtc(`${first}T${read.time}`, zone);
  return soonest && Date.parse(soonest) > after.getTime()
    ? soonest
    : wallTimeToUtc(`${addDays(first, 1)}T${read.time}`, zone);
}
