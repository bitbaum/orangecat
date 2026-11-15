/**
 * Free time, computed: the start times a person can actually be booked at,
 * and the open stretches of a day.
 *
 * A booking page that offers every time inside opening hours lets two people
 * ask for the same hour, and lets someone book over the provider's dentist.
 * Here a time is offered only when the whole booking fits between what is
 * already in the provider's calendar, with room around it and enough notice.
 *
 * Opening hours are wall-clock times in the provider's zone and each
 * candidate is turned into an instant on its own day, so a rule like "9 to
 * 17" stays 9 to 17 across a daylight-saving change. Pure: no I/O, no clock
 * of its own.
 */

import { minutesOf, timeFromMinutes, timeSlots, weekday } from '@bitbaum/whenkit';
import type { DailyHours, ISODate, WallTime } from '@bitbaum/whenkit';
import { wallTimeToUtc } from '@/utils/timezone';

/** A stretch of time that is taken, as two instants in milliseconds. */
export interface Busy {
  start: number;
  end: number;
}

/** How far apart offered start times are. */
export const SLOT_STEP_MINUTES = 30;
/** How soon a booking may start: nobody is booked for five minutes from now. */
export const NOTICE_MINUTES_DEFAULT = 120;
/** How far ahead a time may be asked for. */
export const BOOK_AHEAD_DAYS_MAX = 90;

/** Overlapping and touching stretches as one, in time order. Pure. */
export function mergeBusy(busy: readonly Busy[]): Busy[] {
  const sorted = busy.filter(b => b.end > b.start).sort((a, b) => a.start - b.start);
  const out: Busy[] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b.start <= last.end) {
      last.end = Math.max(last.end, b.end);
    } else {
      out.push({ start: b.start, end: b.end });
    }
  }
  return out;
}

/** Does `[start, end)` touch anything taken, with `bufferMs` of room kept on both sides? Pure. */
export function isTaken(start: number, end: number, busy: readonly Busy[], bufferMs = 0): boolean {
  return busy.some(b => start < b.end + bufferMs && end > b.start - bufferMs);
}

export interface FreeStartsInput {
  day: ISODate;
  /** The provider's zone: opening hours are read in it. */
  zone: string;
  hours: DailyHours;
  /** 0 = Sunday … 6 = Saturday; omitted = every day. */
  openWeekdays?: readonly number[];
  lengthMinutes: number;
  busy: readonly Busy[];
  /** Now, as an instant. */
  nowMs: number;
  stepMinutes?: number;
  noticeMinutes?: number;
  /** Room kept free before and after what is already there. */
  bufferMinutes?: number;
}

/** The start times on `day` at which a booking of `lengthMinutes` fits. Pure. */
export function freeStarts(input: FreeStartsInput): WallTime[] {
  if (input.openWeekdays && !input.openWeekdays.includes(weekday(input.day))) {
    return [];
  }
  const earliest = input.nowMs + (input.noticeMinutes ?? NOTICE_MINUTES_DEFAULT) * 60_000;
  const lengthMs = input.lengthMinutes * 60_000;
  const bufferMs = (input.bufferMinutes ?? 0) * 60_000;
  const busy = mergeBusy(input.busy);
  return timeSlots({
    hours: input.hours,
    stepMinutes: input.stepMinutes ?? SLOT_STEP_MINUTES,
    lengthMinutes: input.lengthMinutes,
  }).filter(time => {
    const iso = wallTimeToUtc(`${input.day}T${time}`, input.zone);
    if (!iso) {
      return false;
    }
    const start = Date.parse(iso);
    return start >= earliest && !isTaken(start, start + lengthMs, busy, bufferMs);
  });
}

export interface FreeWindow {
  from: WallTime;
  to: WallTime;
  minutes: number;
}

/**
 * The open stretches of one day between two wall-clock times, at least
 * `minMinutes` long: what "when am I free tomorrow?" is answered from. Pure.
 */
export function freeWindows(input: {
  day: ISODate;
  zone: string;
  hours: DailyHours;
  busy: readonly Busy[];
  minMinutes?: number;
  /** Nothing before this instant counts as free (the part of today already gone). */
  notBeforeMs?: number;
}): FreeWindow[] {
  const open = wallTimeToUtc(`${input.day}T${input.hours.start}`, input.zone);
  const close = wallTimeToUtc(`${input.day}T${input.hours.end}`, input.zone);
  if (!open || !close) {
    return [];
  }
  const dayStart = Date.parse(open);
  const dayEnd = Date.parse(close);
  const startMinute = minutesOf(input.hours.start);
  // Rounded up to the quarter hour: "free from 10:07" is not how anyone plans.
  const wall = (ms: number, up: boolean) => {
    const raw = startMinute + (ms - dayStart) / 60_000;
    return timeFromMinutes((up ? Math.ceil(raw / 15) : Math.floor(raw / 15)) * 15);
  };
  const out: FreeWindow[] = [];
  let cursor = Math.max(dayStart, input.notBeforeMs ?? dayStart);
  const push = (until: number) => {
    const from = wall(cursor, true);
    const to = wall(until, false);
    const minutes = minutesOf(to) - minutesOf(from);
    if (minutes >= (input.minMinutes ?? 30)) {
      out.push({ from, to, minutes });
    }
  };
  for (const b of mergeBusy(input.busy)) {
    if (b.end <= cursor) {
      continue;
    }
    if (b.start >= dayEnd) {
      break;
    }
    if (b.start > cursor) {
      push(b.start);
    }
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < dayEnd) {
    push(dayEnd);
  }
  return out;
}
