/**
 * The schedule a barter side promises: one row per delivery, each with its
 * due date. Pure, so the dates a person agreed to are tested, not trusted.
 */

import type { BarterCadence, BarterSide } from '@/config/barter';

export interface PlannedDelivery {
  seq: number;
  what: string;
  due_on: string;
}

/** Add whole months, keeping the day where it exists (31 Jan + 1 month = 28/29 Feb). */
function addMonths(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const lastOfTarget = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, lastOfTarget)));
}

/** The day `i` weeks or months after the first one. */
export function stepDate(start: Date, every: BarterCadence, i: number): Date {
  if (every === 'week') {
    return new Date(start.getTime() + i * 7 * 86_400_000);
  }
  if (every === 'month') {
    return addMonths(start, i);
  }
  return start;
}

/** Every delivery one side owes, in order. */
export function planDeliveries(side: BarterSide): PlannedDelivery[] {
  const start = new Date(`${side.starts_on}T00:00:00Z`);
  const times = side.every === 'once' ? 1 : side.times;
  return Array.from({ length: times }, (_, i) => ({
    seq: i + 1,
    what: side.gives,
    due_on: stepDate(start, side.every, i).toISOString().slice(0, 10),
  }));
}
