/**
 * What repeats: one rule for to-dos and calendar entries alike, stored as the
 * RFC 5545 text every calendar app reads ("FREQ=WEEKLY;BYDAY=MO").
 *
 * Only the rules a person can choose or say are kept: every day, weekday,
 * week (on some days), month, year, and every second or third of those. A rule
 * outside that is refused, never half understood.
 *
 * Linked calendars are expanded by ical.js in a worker (ics-read.ts), because
 * a stranger's file can hold anything and hang the thread. That worker is not
 * used here on purpose: it starts a thread per read, takes one file at a time
 * and turns the ninth away, which is no way to read somebody's own day. These
 * rules are few and every loop below is bounded. A test reads the same rules
 * through both and compares the dates.
 *
 * Pure. Days are `YYYY-MM-DD` on the person's own calendar; the clock is put
 * back on by whoever asks, so nine o'clock stays nine across summer time.
 */
import { addDays, daysBetween, weekday, type ISODate } from '@bitbaum/whenkit';

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WORKDAYS = [1, 2, 3, 4, 5];
const UNITS = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' } as const;
type Freq = keyof typeof UNITS;

export interface RepeatRule {
  freq: Freq;
  /** Every how many of them. */
  interval: number;
  /** Weekly only: the weekdays, Sunday is 0. Empty = the day it starts on. */
  days: number[];
  /**
   * Set when the day of the month is one that some months do not have: such a
   * month then uses its last day. Without it the day is the one it starts on.
   */
  monthDay: number | null;
  /** Set with monthDay on a yearly rule: 29 February. */
  month: number | null;
}

/** How a repeating thing is handed out: the rule, and the rule as a person says it. */
export interface Repeats {
  rule: string;
  words: string;
}

const INTERVAL_MAX = 99;
/** Steps one walk may take: a daily rule for more than fifty years. */
const STEPS_MAX = 20_000;

const plain = (freq: Freq, interval = 1, days: number[] = []): RepeatRule => ({
  freq,
  interval,
  days,
  monthDay: null,
  month: null,
});

/**
 * The end of a month as rules say it. The 31st, and 29 February, are "the last
 * day", which every calendar app reads. The 29th and 30th need the longer form
 * ("28,29,30, whichever comes last"): it is in the standard, though not every
 * app reads it.
 */
const monthEnd = (day: number, month: number | null) =>
  day === 31 || month
    ? 'BYMONTHDAY=-1'
    : `BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => i + 28).join(',')};BYSETPOS=-1`;

/** Pure. */
export function ruleText(r: RepeatRule): string {
  return [
    `FREQ=${r.freq}`,
    r.interval > 1 ? `INTERVAL=${r.interval}` : null,
    r.days.length ? `BYDAY=${r.days.map(d => DAY_CODES[d]).join(',')}` : null,
    r.month ? `BYMONTH=${r.month}` : null,
    r.monthDay ? monthEnd(r.monthDay, r.month) : null,
  ]
    .filter(Boolean)
    .join(';');
}

/** Monday first, each once: one rule has one text. */
const inWeekOrder = (days: number[]) =>
  [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

/** An RFC 5545 rule, or null when it says anything these rules do not cover. Pure. */
export function parseRule(text: string): RepeatRule | null {
  const parts = text
    .trim()
    .toUpperCase()
    .replace(/^RRULE:/, '')
    .split(';')
    .filter(Boolean)
    .map(p => p.split('='));
  const has = new Map(parts.map(([k = '', v = '']) => [k, v]));
  const known = ['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'BYSETPOS', 'BYMONTH', 'WKST'];
  const freq = has.get('FREQ') as Freq | undefined;
  if (
    !freq ||
    !Object.prototype.hasOwnProperty.call(UNITS, freq) ||
    has.size !== parts.length ||
    [...has.keys()].some(k => !known.includes(k)) ||
    (has.has('WKST') && has.get('WKST') !== 'MO')
  ) {
    return null;
  }
  const interval = Number(has.get('INTERVAL') ?? 1);
  if (!Number.isInteger(interval) || interval < 1 || interval > INTERVAL_MAX) {
    return null;
  }
  const days = (has.get('BYDAY')?.split(',') ?? []).map(d =>
    (DAY_CODES as readonly string[]).indexOf(d)
  );
  if (days.includes(-1) || (days.length > 0 && freq !== 'WEEKLY')) {
    return null;
  }
  const rule = plain(freq, interval, inWeekOrder(days));
  const byMonthDay = has.get('BYMONTHDAY');
  const setPos = has.has('BYSETPOS') ? `;BYSETPOS=${has.get('BYSETPOS')}` : '';
  if (byMonthDay === undefined) {
    return setPos || has.has('BYMONTH') ? null : rule;
  }
  const said = `BYMONTHDAY=${byMonthDay}${setPos}`;
  if (freq === 'YEARLY') {
    const leapDay = has.get('BYMONTH') === '2' && said === monthEnd(29, 2);
    return leapDay ? { ...rule, month: 2, monthDay: 29 } : null;
  }
  const monthDay = [29, 30, 31].find(d => said === monthEnd(d, null));
  return freq === 'MONTHLY' && monthDay && !has.has('BYMONTH') ? { ...rule, monthDay } : null;
}

/** "every Monday and Thursday", "every 2 weeks on Monday", "every weekday". Pure. */
function wordsOf(r: RepeatRule): string {
  const names = r.days.map(d => DAY_NAMES[d]);
  const listed =
    names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  const workdays = r.days.join() === WORKDAYS.join();
  if (r.interval > 1) {
    return `every ${r.interval} ${UNITS[r.freq]}s${listed ? ` on ${workdays ? 'weekdays' : listed}` : ''}`;
  }
  if (r.days.length === 7) {
    return 'every day';
  }
  return `every ${workdays ? 'weekday' : (listed ?? UNITS[r.freq])}`;
}

/** The stored text with its words, or null for a thing that happens once. Pure. */
export function repeatsOf(rule: string | null | undefined): Repeats | null {
  const parsed = rule ? parseRule(rule) : null;
  return rule && parsed ? { rule, words: wordsOf(parsed) } : null;
}

const dayOfMonth = (day: ISODate) => Number(day.slice(8, 10));

/** The same day some months on; a day that month does not have is its last. Pure. */
export function addMonths(day: ISODate, months: number, monthDay = dayOfMonth(day)): ISODate {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(monthDay, last))).toISOString().slice(0, 10);
}

/**
 * The rule with the day it falls on written in, where the start alone would
 * not keep it: the weekday of a weekly rule, and the 29th to 31st of a month.
 * Pure.
 */
export function anchored(rule: RepeatRule, day: ISODate): RepeatRule {
  const d = dayOfMonth(day);
  if (rule.freq === 'WEEKLY') {
    return rule.days.length ? rule : { ...rule, days: [weekday(day)] };
  }
  if (rule.freq === 'MONTHLY') {
    return { ...rule, monthDay: d > 28 ? d : null };
  }
  const leapDay = rule.freq === 'YEARLY' && day.slice(5) === '02-29';
  return { ...rule, month: leapDay ? 2 : null, monthDay: leapDay ? 29 : null };
}

/** The first day the rule falls on, on or after `day`. Pure. */
export function firstDay(rule: RepeatRule, day: ISODate): ISODate {
  if (rule.freq !== 'WEEKLY' || rule.days.length === 0) {
    return day;
  }
  let d = day;
  for (let i = 0; i < 7 && !rule.days.includes(weekday(d)); i++) {
    d = addDays(d, 1);
  }
  return d;
}

/** The day after `day` on which the rule falls again; `day` is one it falls on. Pure. */
function step(rule: RepeatRule, day: ISODate): ISODate {
  const { freq, interval } = rule;
  if (freq === 'DAILY') {
    return addDays(day, interval);
  }
  if (freq !== 'WEEKLY') {
    return addMonths(day, freq === 'YEARLY' ? interval * 12 : interval, rule.monthDay ?? undefined);
  }
  const days = rule.days.length ? rule.days : [weekday(day)];
  const fromMonday = (weekday(day) + 6) % 7;
  const later = days.map(d => (d + 6) % 7).sort((a, b) => a - b);
  const next = later.find(d => d > fromMonday);
  return addDays(
    day,
    next !== undefined ? next - fromMonday : interval * 7 - fromMonday + later[0]
  );
}

/**
 * The next day after both `day` and `today`: ticking off what was due three
 * Mondays ago is for this week, not a tick for each Monday missed. Pure.
 */
export function nextDay(rule: RepeatRule, day: ISODate, today: ISODate): ISODate {
  const from = day > today ? day : today;
  let d = day;
  for (let i = 0; i < STEPS_MAX && d <= from; i++) {
    d = step(rule, d);
  }
  return d;
}

/** Every day the rule falls on between two days, both included, from the day it starts. Pure. */
export function daysOf(
  rule: RepeatRule,
  start: ISODate,
  from: ISODate,
  until: ISODate,
  max = 400
): ISODate[] {
  const out: ISODate[] = [];
  let d = firstDay(rule, start);
  for (let i = 0; i < STEPS_MAX && d <= until && out.length < max; i++) {
    if (d >= from) {
      out.push(d);
    }
    d = step(rule, d);
  }
  return out;
}

const SPAN_DAYS = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 } as const;

/**
 * Where a series starts, and its rule, once one of its days is moved to
 * `to`. The whole series moves by as much as the nearest of its days does, so
 * dragging the third Monday to Tuesday makes them all Tuesdays, and the ones
 * already behind us stay in the calendar. Pure.
 */
export function moveSeries(
  rule: RepeatRule,
  start: ISODate,
  to: ISODate
): { start: ISODate; rule: RepeatRule } {
  const reach = SPAN_DAYS[rule.freq] * rule.interval;
  const near = daysOf(rule, start, addDays(to, -reach), addDays(to, reach));
  const nearest = near.reduce(
    (best, d) => (Math.abs(daysBetween(d, to)) < Math.abs(daysBetween(best, to)) ? d : best),
    near[0] ?? start
  );
  const by = daysBetween(nearest, to);
  const moved = addDays(start, by);
  const days = inWeekOrder(rule.days.map(d => (((d + by) % 7) + 7) % 7));
  return { start: moved, rule: anchored({ ...rule, days }, moved) };
}

// ── The words ───────────────────────────────────────────────────────────────

/** Weekday words, English and German, with the plural and the "-s" that already mean "every". */
const WEEKDAY_WORDS: ReadonlyArray<readonly [string, number]> = [
  ['sun(?:days?)?|sonntags?', 0],
  ['mon(?:days?)?|montags?', 1],
  ['tue(?:s(?:days?)?)?|dienstags?', 2],
  ['wed(?:nesdays?)?|mittwochs?', 3],
  ['thu(?:r(?:s(?:days?)?)?)?|donnerstags?', 4],
  ['fri(?:days?)?|freitags?', 5],
  ['sat(?:urdays?)?|samstags?', 6],
];
const ANY_WEEKDAY = WEEKDAY_WORDS.map(([w]) => w).join('|');
const EVERY = 'every|each|jeden|jede|jedes|alle';
const edge = (inner: string) => `(?<![\\p{L}\\p{N}])(?:${inner})(?![\\p{L}\\p{N}])`;

const UNIT_WORDS: ReadonlyArray<readonly [string, Freq]> = [
  ['days?|tage?n?', 'DAILY'],
  ['weeks?|wochen?', 'WEEKLY'],
  ['months?|monate?n?', 'MONTHLY'],
  ['years?|jahre?n?', 'YEARLY'],
];
const ANY_UNIT = UNIT_WORDS.map(([w]) => w).join('|');
const COUNT_WORDS: Record<string, number> = {
  other: 2,
  second: 2,
  two: 2,
  zwei: 2,
  zweite: 2,
  zweiten: 2,
  zweites: 2,
  third: 3,
  three: 3,
  drei: 3,
  four: 4,
  vier: 4,
  six: 6,
  sechs: 6,
};
const WORKDAY = new RegExp(
  edge(`(?:${EVERY})\\s+(?:weekday|workday|working day|werktage?)|werktags`),
  'iu'
);
const ON_DAYS = new RegExp(
  edge(
    `(?:${EVERY})\\s+(?:${ANY_WEEKDAY})(?:(?:\\s*,\\s*|\\s+(?:and|und)\\s+|\\s*,\\s*(?:and|und)\\s+)(?:${EVERY})?\\s*(?:${ANY_WEEKDAY}))*`
  ),
  'iu'
);
const ON_UNIT = new RegExp(
  edge(
    `(?:${EVERY})\\s+(?:(\\d{1,2}|${Object.keys(COUNT_WORDS).join('|')})\\.?\\s+)?(${ANY_UNIT})`
  ),
  'iu'
);
/**
 * "daily" alone is an adjective as often as not ("write the weekly report"),
 * so it counts only as the last word, and not after "the" ("read the daily").
 */
const LAST_WORD: ReadonlyArray<readonly [RegExp, Freq]> = [
  [/(?<!\p{L}|(?:the|an?|my|der|die|das|mein)\s)(?:daily|t[aä]glich)\s*[.!]?\s*$/iu, 'DAILY'],
  [/(?<!\p{L}|(?:the|an?|my|der|die|das|mein)\s)(?:weekly|w[oö]chentlich)\s*[.!]?\s*$/iu, 'WEEKLY'],
  [/(?<!\p{L}|(?:the|an?|my|der|die|das|mein)\s)(?:monthly|monatlich)\s*[.!]?\s*$/iu, 'MONTHLY'],
  [
    /(?<!\p{L}|(?:the|an?|my|der|die|das|mein)\s)(?:yearly|annually|j[aä]hrlich)\s*[.!]?\s*$/iu,
    'YEARLY',
  ],
];

const is = (words: string, text: string) => new RegExp(`^(?:${words})$`, 'iu').test(text);

function saidRule(text: string): { rule: RepeatRule; at: number; length: number } | null {
  const workday = WORKDAY.exec(text);
  if (workday) {
    return { rule: plain('WEEKLY', 1, WORKDAYS), at: workday.index, length: workday[0].length };
  }
  const onDays = ON_DAYS.exec(text);
  if (onDays) {
    const said = onDays[0].match(new RegExp(edge(ANY_WEEKDAY), 'giu')) ?? [];
    const days = said.map(w => WEEKDAY_WORDS.find(([names]) => is(names, w))?.[1] ?? 0);
    return {
      rule: plain('WEEKLY', 1, inWeekOrder(days)),
      at: onDays.index,
      length: onDays[0].length,
    };
  }
  const onUnit = ON_UNIT.exec(text);
  if (onUnit) {
    const count = (onUnit[1] ?? '1').toLowerCase();
    const interval = COUNT_WORDS[count] ?? Number(count);
    const freq = UNIT_WORDS.find(([names]) => is(names, onUnit[2]))?.[1];
    return freq && interval >= 1
      ? { rule: plain(freq, interval), at: onUnit.index, length: onUnit[0].length }
      : null;
  }
  for (const [re, freq] of LAST_WORD) {
    const hit = re.exec(text);
    if (hit) {
      return { rule: plain(freq), at: hit.index, length: hit[0].length };
    }
  }
  return null;
}

/** "Water the plants every Monday at 9" as the rule and the words that are left. Pure. */
export function takeRepeat(text: string): { rule: RepeatRule; rest: string } | null {
  const said = saidRule(text);
  return said
    ? { rule: said.rule, rest: `${text.slice(0, said.at)} ${text.slice(said.at + said.length)}` }
    : null;
}

/**
 * How often, as a form, a person or a program gives it: a rule ("FREQ=DAILY"),
 * one word ("weekday", "week") or a phrase ("every Monday"). Null when it
 * cannot be read whole. Pure.
 */
export function readRepeat(value: string): RepeatRule | null {
  const text = value.trim();
  if (/^(?:rrule:)?freq=/i.test(text)) {
    return parseRule(text);
  }
  for (const words of [text, `every ${text}`]) {
    const said = takeRepeat(words);
    if (said && !said.rest.trim()) {
      return said.rule;
    }
  }
  return null;
}
