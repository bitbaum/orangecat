/**
 * The agenda as the calendar page draws it: grouped by day in the person's
 * own clock, each row with its time already written. The page formats
 * nothing itself, so it cannot disagree with what a bot was told.
 */

import { addDays, daysBetween, nextDays } from '@bitbaum/whenkit';
import { isValidTimeZone } from '@/utils/timezone';
import type { Agenda, AgendaItem, AgendaSource } from './calendar';
import { DUE_DAY_TIME } from './due';
import { wallText } from './when-text';

export interface CalendarPageRow {
  source: AgendaSource;
  /** Present for an own entry, which the page can remove. */
  entryId?: string;
  /** Present for a task or a reminder, which the page can tick off or move. */
  taskId?: string;
  title: string;
  /** "09:00", "09:00 to 09:30", "until 11:00" on the last of several days, or "All day". */
  time: string;
  location: string | null;
  /** Who wrote an own entry: 'me', 'cat', or the id of a bot or a program. */
  madeBy?: string;
  /** The name of the program, when a connected one wrote it. */
  madeByName?: string;
  /** The name of the linked calendar it came from. */
  calendarName?: string;
  /** Where that calendar is kept, which is where its entries are changed. */
  provider?: AgendaItem['provider'];
  /** The page that acts on it: a booking to answer, an event to open. */
  href?: string;
  notes?: string;
  /** "every Monday": changing or removing this one changes all of its days. */
  repeats?: string;
  /** Present when it lasts several days and is drawn on each: the first and the last. */
  firstDay?: string;
  lastDay?: string;
  /** Minutes after midnight in the person's clock, for placing it on a time grid; null = all day. */
  startMinute: number | null;
  /** Where it ends on that grid; never past midnight, at least a quarter hour after it starts. */
  endMinute: number | null;
}

export interface CalendarPageDay {
  /** YYYY-MM-DD in the person's zone. */
  day: string;
  rows: CalendarPageRow[];
}

export interface CalendarPage {
  /** Today in the person's own clock. */
  today: string;
  days: number;
  /** The zone the times are written in; null = UTC. */
  zone: string | null;
  byDay: CalendarPageDay[];
  googleNote: string | null;
}

const minuteOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const MIDNIGHT = 24 * 60;
/** Days one item may be drawn on: the widest view, and a little. */
const DAYS_DRAWN_MAX = 62;

/** The hours an item takes on one of its days, and how that reads. */
function hoursOn(
  day: string,
  first: { day: string; time: string },
  last: { day: string; time: string } | null
): Pick<CalendarPageRow, 'time' | 'startMinute' | 'endMinute'> {
  const starts = day === first.day;
  const ends = last !== null && day === last.day;
  if (!starts && !ends) {
    return { time: 'All day', startMinute: null, endMinute: null };
  }
  const startMinute = starts ? minuteOf(first.time) : 0;
  const end = !last ? startMinute + 30 : ends ? minuteOf(last.time) : MIDNIGHT;
  return {
    time: !starts
      ? `until ${last?.time}`
      : last && !(ends && last.time === first.time)
        ? `${first.time} to ${last.time}`
        : first.time,
    startMinute,
    endMinute: Math.min(Math.max(startMinute + 15, end), MIDNIGHT),
  };
}

/** One row for each day the item is on, first day first. */
function rowsOf(
  item: AgendaItem,
  zone: string | null,
  shown: { from: string; to: string } | null
): Array<{ day: string; row: CalendarPageRow }> {
  const wall = (iso: string) => {
    const [day = '', time = ''] = wallText(iso, zone).split(' ');
    return { day, time };
  };
  const first = wall(item.start);
  // A task due "that day" is stored at the day's last minute; it has no hour.
  const dueThatDay = item.source !== 'calendar' && first.time === DUE_DAY_TIME;
  const wholeDay = item.allDay || item.start.length === 10 || dueThatDay;
  let last = item.end ? wall(item.end) : null;
  if (last && !wholeDay && last.day > first.day && last.time === '00:00') {
    // Until midnight is not a visit to the next day.
    last = { day: addDays(last.day, -1), time: '24:00' };
  }
  const lastDay = last && last.day > first.day ? last.day : first.day;
  const from = shown && shown.from > first.day ? shown.from : first.day;
  const to = shown && shown.to < lastDay ? shown.to : lastDay;
  const same = {
    source: item.source,
    ...(item.source === 'calendar' && item.id ? { entryId: item.id } : {}),
    ...((item.source === 'task' || item.source === 'reminder') && item.id
      ? { taskId: item.id }
      : {}),
    title: item.title,
    location: item.location ?? null,
    ...(item.notes ? { notes: item.notes } : {}),
    ...(item.repeats ? { repeats: item.repeats.words } : {}),
    ...(item.madeBy ? { madeBy: item.madeBy } : {}),
    ...(item.madeByName ? { madeByName: item.madeByName } : {}),
    ...(item.calendarName ? { calendarName: item.calendarName } : {}),
    ...(item.provider ? { provider: item.provider } : {}),
    ...(item.href ? { href: item.href } : {}),
    ...(lastDay > first.day ? { firstDay: first.day, lastDay } : {}),
  };
  return (from > to ? [] : nextDays(from, Math.min(daysBetween(from, to) + 1, DAYS_DRAWN_MAX))).map(
    day => ({
      day,
      row: {
        ...same,
        ...(wholeDay
          ? { time: 'All day', startMinute: null, endMinute: null }
          : hoursOn(day, first, last)),
      },
    })
  );
}

/** Pure. */
export function agendaForPage(
  agenda: Agenda,
  zone: string | null,
  now: Date = new Date()
): CalendarPage {
  const known = zone && isValidTimeZone(zone) ? zone : null;
  // Only the days that were asked for: an entry that began last week is drawn from here on.
  const shown = agenda.span
    ? {
        from: wallText(agenda.span.from, known).slice(0, 10),
        to: wallText(new Date(Date.parse(agenda.span.until) - 1).toISOString(), known).slice(0, 10),
      }
    : null;
  const days = new Map<string, CalendarPageRow[]>();
  for (const { day, row } of agenda.items.flatMap(item => rowsOf(item, known, shown))) {
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  const byDay = [...days]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, rows]) => ({ day, rows }));
  return {
    today: wallText(now.toISOString(), known).slice(0, 10),
    days: agenda.days,
    zone: known,
    byDay,
    googleNote: agenda.googleNote,
  };
}
