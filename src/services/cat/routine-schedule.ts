/**
 * When a Cat routine runs: a time of day, in the person's zone, on some
 * days of the week ("every day", "weekdays", "Mondays"). Pure: no clock, no
 * database; `now` is always passed in.
 *
 * A routine runs at most once per day in its own zone, and never long after
 * its time: a morning weather report is not sent at midnight because the box
 * was down at eight. A run that is that late is skipped and the next one set.
 */

import { isTimeLocal } from '@/services/companions/routines-store';
import { instantToWallTime, wallTimeToUtc } from '@/utils/timezone';

/** ISO weekdays, Monday = 1 … Sunday = 7. */
export const EVERY_DAY: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
export const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];
const WEEKEND: readonly number[] = [6, 7];

/** How late past its time a run may still go out; later, it waits for the next day. */
export const LATE_LIMIT_MS = 3 * 60 * 60 * 1000;

/** A day name, whole: "mon", "monday", "mondays", German "mo", "montag". */
const DAY_NAMES: Array<[RegExp, number]> = [
  [/^(mon(day)?s?|mo|montags?)$/, 1],
  [/^(tue(s(day)?)?s?|di|dienstags?)$/, 2],
  [/^(wed(nesday)?s?|mi|mittwochs?)$/, 3],
  [/^(thu(r(s(day)?)?)?s?|do|donnerstags?)$/, 4],
  [/^(fri(day)?s?|fr|freitags?)$/, 5],
  [/^(sat(urday)?s?|sa|samstags?)$/, 6],
  [/^(sun(day)?s?|so|sonntags?)$/, 7],
];

function dayNumber(word: string): number | null {
  return DAY_NAMES.find(([re]) => re.test(word))?.[1] ?? null;
}

const DAY_WORDS = [
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
  'Sundays',
];

/**
 * The days a routine runs on, from what the model or the person wrote:
 * nothing or "daily" → every day; "weekdays"; "weekends"; or day names
 * ("mon, thu", "Monday"). Null when it cannot be read. Pure.
 */
export function parseRoutineDays(value: unknown): number[] | null {
  if (Array.isArray(value)) {
    const days = [...new Set(value.map(Number))].filter(
      d => Number.isInteger(d) && d >= 1 && d <= 7
    );
    return days.length > 0 && days.length === value.length ? days.sort() : null;
  }
  if (value === undefined || value === null) {
    return [...EVERY_DAY];
  }
  const text = String(value).trim().toLowerCase();
  if (!text || /^(daily|every ?day|each day|t[äa]glich|jeden tag|all)$/.test(text)) {
    return [...EVERY_DAY];
  }
  if (/^(weekdays?|workdays?|mon-fri|werktags?|wochentags?)$/.test(text)) {
    return [...WEEKDAYS];
  }
  if (/^(weekends?|wochenende)$/.test(text)) {
    return [...WEEKEND];
  }
  const days = new Set<number>();
  for (const word of text.split(/[\s,;/&+]+|\band\b|\bund\b/).filter(Boolean)) {
    const day = dayNumber(word);
    if (!day) {
      return null;
    }
    days.add(day);
  }
  return days.size > 0 ? [...days].sort() : null;
}

/** "8", "8am", "8:30 pm", "08:00", "20.15" → "HH:MM", or null. Pure. */
export function parseTimeLocal(value: unknown): string | null {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  const m = text.match(/^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|uhr)?$/);
  if (!m) {
    return null;
  }
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? '0');
  if (m[3] === 'pm' && hour < 12) {
    hour += 12;
  }
  if (m[3] === 'am' && hour === 12) {
    hour = 0;
  }
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return isTimeLocal(time) ? time : null;
}

/** "2026-11-16" in the zone → its ISO weekday. Pure. */
function isoWeekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

/** The day ("YYYY-MM-DD") an instant falls on in a zone. Pure. */
export function localDay(instant: Date | string, zone: string): string {
  const iso = instant instanceof Date ? instant.toISOString() : instant;
  return instantToWallTime(iso, zone).slice(0, 10);
}

export interface RoutineSchedule {
  timeLocal: string;
  zone: string;
  days: readonly number[];
}

/**
 * The first instant strictly after `now` at which the routine's time falls
 * on one of its days, in its zone. Daylight-saving edges are the wall-time
 * helper's. Pure.
 */
export function nextRoutineDue(now: Date, s: RoutineSchedule): string {
  for (let add = 0; add <= 8; add++) {
    const day = localDay(new Date(now.getTime() + add * 86_400_000), s.zone);
    if (!s.days.includes(isoWeekday(day))) {
      continue;
    }
    const iso = wallTimeToUtc(`${day}T${s.timeLocal}`, s.zone);
    if (iso && Date.parse(iso) > now.getTime()) {
      return iso;
    }
  }
  // Unreachable for a valid zone, time and at least one day.
  return new Date(now.getTime() + 86_400_000).toISOString();
}

export interface RoutineState extends RoutineSchedule {
  enabled: boolean;
  nextRunAt: string;
  lastRunAt: string | null;
}

/**
 * Should the routine run now? Its next run has come, today is one of its
 * days in its zone, its time today is at most LATE_LIMIT_MS ago, and it has
 * not already run today in that zone. Pure.
 */
export function isRoutineDue(r: RoutineState, now: Date): boolean {
  if (!r.enabled || Date.parse(r.nextRunAt) > now.getTime()) {
    return false;
  }
  const today = localDay(now, r.zone);
  if (!r.days.includes(isoWeekday(today))) {
    return false;
  }
  const slot = wallTimeToUtc(`${today}T${r.timeLocal}`, r.zone);
  if (!slot) {
    return false;
  }
  const late = now.getTime() - Date.parse(slot);
  if (late < 0 || late > LATE_LIMIT_MS) {
    return false;
  }
  return !r.lastRunAt || localDay(r.lastRunAt, r.zone) !== today;
}

/** "every day at 08:00", "on weekdays at 07:30", "on Mondays and Thursdays at 09:00". Pure. */
export function scheduleWords(s: RoutineSchedule): string {
  const days = [...s.days].sort();
  const at = `at ${s.timeLocal} (${s.zone})`;
  if (days.length === 7) {
    return `every day ${at}`;
  }
  if (days.join() === WEEKDAYS.join()) {
    return `on weekdays ${at}`;
  }
  if (days.join() === WEEKEND.join()) {
    return `on weekends ${at}`;
  }
  const names = days.map(d => DAY_WORDS[d - 1]);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `on ${list} ${at}`;
}

const REPEATS =
  /\b(?:every|each)\s+(day|morning|evening|night|weekday|week|(?:mon|tue|wed|thu|fri|sat|sun)\w*)\b|\b(daily|on weekdays|weekday mornings|t[äa]glich|werktags)\b|\bjede[nrs]?\s+(tag|morgen|abend|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b/i;
const DOES =
  /\b(send|tell|give|remind|check|read|list|show|summari[sz]e|report|post|update|let me know|brief|schick|sag|erinner|zeig)\w*/i;

export interface RoutineAsk {
  time: string | null;
  days: string;
}

/**
 * "Every morning at 8, send me the weather in Zurich": a thing to do on a
 * schedule, which is a routine, never a project or a one-off answer. Null
 * unless the message both repeats and asks for something to be done. Pure.
 */
export function routineAsk(message: string): RoutineAsk | null {
  const text = message.slice(0, 400);
  const repeat = REPEATS.exec(text);
  if (!repeat || !DOES.test(text)) {
    return null;
  }
  const at = text.match(/\b(?:at|um|by)\s+(\d{1,2}(?:[:.h]\d{2})?\s*(?:am|pm|uhr)?)/i);
  const word = (repeat[1] ?? repeat[2] ?? repeat[3] ?? '').toLowerCase();
  const day = parseRoutineDays(word);
  const days =
    /weekday|werktag/.test(word) || /\bon weekdays\b|weekday mornings/i.test(text)
      ? 'weekdays'
      : day && day.length === 1
        ? word
        : word === 'week'
          ? 'the day of the week they said (ask if none)'
          : 'daily';
  return { time: at ? parseTimeLocal(at[1]) : null, days };
}

/** What the model is told when a message asks for a routine. Pure. */
export function routineAskNote(ask: RoutineAsk): string {
  return [
    '## This asks for a routine',
    'The person wants something done on its own, on a schedule. Propose routine_add: instruction = what to do each time, in their words, without the schedule; ' +
      `time = ${ask.time ?? 'the time they said, as HH:MM (ask if they named none)'}; days = ${ask.days}.`,
    'Never create_project for this, and do not carry out the instruction now: once they confirm, it runs at that time and arrives in their Messages.',
  ].join('\n');
}
