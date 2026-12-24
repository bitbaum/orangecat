/**
 * A stored moment as words, always in the person's own clock and always with
 * its weekday. A model repeats these words to the person, and it cannot be
 * trusted to work out a weekday itself: live, 2026-12-24, it named a
 * Saturday's date as the coming Monday. Pure.
 */
import { addDays, dayLabel, nextDays, todayIn, type ISODate } from '@bitbaum/whenkit';
import { APP_LOCALE } from '@/utils/locale';
import {
  formatInZone,
  instantToWallTime,
  isValidTimeZone,
  zoneOffsetMinutes,
} from '@/utils/timezone';

/** "Fri", from the day itself: no zone can move it. */
const weekdayShort = (day: ISODate) => dayLabel(day, { locale: APP_LOCALE }).weekdayShort;

/**
 * A moment as "YYYY-MM-DD HH:MM" in the zone (UTC when it is not known), for
 * code that needs its day or its clock. A day with no time stays a day.
 */
export function wallText(start: string, zone: string | null): string {
  if (start.length === 10) {
    return start;
  }
  const wall = zone && isValidTimeZone(zone) ? instantToWallTime(start, zone) : start.slice(0, 16);
  return wall.replace('T', ' ');
}

/** "Mon 2026-11-16 09:00", labelled UTC when the person's zone is unknown. */
export function whenText(start: string, allDay: boolean, zone: string | null): string {
  const wall = wallText(start, zone);
  const day = wall.slice(0, 10);
  if (allDay || start.length === 10) {
    return `${weekdayShort(day)} ${day} (all day)`;
  }
  return `${weekdayShort(day)} ${wall}${zone && isValidTimeZone(zone) ? '' : ' UTC'}`;
}

/** "Fri 25 Dec 2026, 09:00": what a to-do's or a reminder's confirmation says. */
export function momentText(iso: string, zone: string): string {
  const part = (options: Intl.DateTimeFormatOptions) => formatInZone(iso, zone, options);
  const day = [
    part({ weekday: 'short' }),
    part({ day: 'numeric' }),
    part({ month: 'short' }),
    part({ year: 'numeric' }),
  ].join(' ');
  return `${day}, ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
}

/** "Fri 25 Dec 2026": a day, where no clock was named. */
export function dayText(day: ISODate): string {
  return momentText(`${day}T12:00:00Z`, 'UTC').split(',')[0] ?? day;
}

/** "2026-12-24T09:00:00+01:00": the instant with the zone's own offset (UTC when it is not known). Pure. */
export function zonedIso(iso: string, zone: string | null): string {
  const known = isValidTimeZone(zone) ? zone : 'UTC';
  const at = new Date(iso);
  const offset = zoneOffsetMinutes(at, known);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  const ahead = Math.abs(offset);
  return `${instantToWallTime(at.toISOString(), known)}:${two(at.getUTCSeconds())}${offset < 0 ? '-' : '+'}${two(ahead / 60)}:${two(ahead % 60)}`;
}

/** Nobody planned anything here before this day. */
export const EARLIEST_DUE = '2015-01-01T00:00:00.000Z';

/**
 * A stored due date, or null when it cannot be one. Until 2026-12-24
 * "tomorrow at 9" was stored as 1 September 2001; those rows read as having
 * no date, not as late since 2001.
 */
export function knownDue(due: string | null | undefined): string | null {
  return due && Date.parse(due) >= Date.parse(EARLIEST_DUE) ? due : null;
}

const COMING_DAYS = 14;

/** The next two weeks with their weekdays, so a model reads a date instead of working it out. */
export function comingDaysLine(now: Date, zone: string): string {
  const days = nextDays(addDays(todayIn(zone, now), 1), COMING_DAYS);
  return `The coming days: ${days.map(d => `${weekdayShort(d)} ${d}`).join(', ')}. Take the date of a weekday from this list; never work it out yourself.`;
}
