/** "today at 20:00", "tomorrow at 09:30", "on Sat, 3 Jan at 20:00": a time as a person says it. */

import { formatInZone, isValidTimeZone } from '@/utils/timezone';

const DAY_MS = 24 * 60 * 60 * 1000;

const dayOf = (at: Date, zone: string): string =>
  formatInZone(at, zone, { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA');

export function whenWords(iso: string, zone: string | null | undefined, now: Date): string {
  const tz = isValidTimeZone(zone) ? zone : 'UTC';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) {
    return 'soon';
  }
  const time = formatInZone(at, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const day = dayOf(at, tz);
  if (day === dayOf(now, tz)) {
    return `today at ${time}`;
  }
  if (day === dayOf(new Date(now.getTime() + DAY_MS), tz)) {
    return `tomorrow at ${time}`;
  }
  const date = formatInZone(at, tz, { weekday: 'short', day: 'numeric', month: 'short' });
  return `on ${date} at ${time}`;
}

/** Whole days between two moments, at least one. */
export function daysBetween(fromIso: string, now: Date): number {
  const from = new Date(fromIso).getTime();
  return Number.isNaN(from) ? 1 : Math.max(1, Math.floor((now.getTime() - from) / DAY_MS));
}
