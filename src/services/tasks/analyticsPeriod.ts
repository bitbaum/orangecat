/**
 * "Today" and "the last 30 days" begin at midnight where the person is. The
 * server's own midnight counted what was done late in the evening as the next
 * day's.
 */
import { addDays, todayIn } from '@bitbaum/whenkit';
import { wallTimeToUtc } from '@/utils/timezone';

/** Midnight of the day `daysBack` days ago on the person's clock, as an instant. Pure. */
export function dayStart(zone: string, daysBack = 0, now: Date = new Date()): string {
  return wallTimeToUtc(`${addDays(todayIn(zone, now), -daysBack)}T00:00`, zone) as string;
}

/** The `days` a page asked for, kept between one day and a year. Pure. */
export function periodDays(value: string | null, unsaid: number): number {
  return Math.min(365, Math.max(1, parseInt(value || '', 10) || unsaid));
}
