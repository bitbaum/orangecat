/**
 * The open stretches of a person's coming days, in words, for whoever reads
 * their agenda: "Free: Mon 16 Nov 10:00–12:00, 14:30–18:00". Worked out in
 * code from the same agenda, so "when am I free tomorrow?" is read, not
 * subtracted by a model.
 */

import { addDays } from '@bitbaum/whenkit';
import type { DailyHours } from '@bitbaum/whenkit';
import { freeWindows } from '@/domain/scheduling/free';
import { busyFromAgenda } from '@/services/scheduling/busy';
import { isValidTimeZone } from '@/utils/timezone';
import type { Agenda } from './calendar';
import { wallText } from './when-text';

/** The part of a day a person means by "free": not six in the morning. */
export const WAKING_HOURS: DailyHours = { start: '08:00', end: '20:00' };
/** Days ahead it is written for; a longer agenda is a list, not a plan. */
const FREE_DAYS_MAX = 7;
/** A gap shorter than this is not time anyone can use. */
const FREE_MIN_MINUTES = 30;

/** Pure. Empty when the zone is unknown: free time in UTC would be wrong by hours. */
export function freeTimeText(agenda: Agenda, zone: string | null, now: Date = new Date()): string {
  if (!zone || !isValidTimeZone(zone)) {
    return '';
  }
  const busy = busyFromAgenda(agenda.items);
  const today = wallText(now.toISOString(), zone).slice(0, 10);
  const lines: string[] = [];
  for (let i = 0; i < Math.min(agenda.days, FREE_DAYS_MAX); i++) {
    const day = addDays(today, i);
    const windows = freeWindows({
      day,
      zone,
      hours: WAKING_HOURS,
      busy,
      minMinutes: FREE_MIN_MINUTES,
      notBeforeMs: now.getTime(),
    });
    lines.push(
      `- ${day}: ${windows.length > 0 ? windows.map(w => `${w.from} to ${w.to}`).join(', ') : 'nothing free'}`
    );
  }
  return [
    `Free between ${WAKING_HOURS.start} and ${WAKING_HOURS.end} (times in ${zone}), from what is in the calendar:`,
    ...lines,
  ].join('\n');
}
