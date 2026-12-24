/**
 * The day it is, in the person's clock, for the top of the Cat's prompt.
 *
 * Dogfooded 2026-11-15: asked to write a refund request to Google for this
 * month's bill, the Cat dated every line "November 2024". A model knows the
 * world up to its training, not today; without the date it fills in a year
 * of its own, and a letter with the wrong year is worse than none. Pure.
 */
import { comingDaysLine } from '@/services/planner/when-text';
import { APP_LOCALE } from '@/utils/locale';
import { isValidTimeZone } from '@/utils/timezone';

export function todayLine(now: Date, zone: string | null | undefined): string {
  const tz = zone && isValidTimeZone(zone) ? zone : 'UTC';
  const when = new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone: tz,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return `## Today\nIt is ${when} (${tz}). Use this date and year in anything you write; never assume another year or invent dates.\n${comingDaysLine(now, tz)}`;
}
