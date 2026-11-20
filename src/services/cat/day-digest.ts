/**
 * "Your day": the morning message a person reads on their phone. What is in
 * their calendar today (their own entries, Google, the calendars they
 * linked), what is due on their to-do list, and what is overdue, in their
 * own clock, one line each, with one button that opens the calendar.
 *
 * The owner, 2026-11-15: the calendar and the list are there, so the bots
 * should keep him up to date on them, "low-key", the way Loki's evening
 * digest did. It is written in code, not by a model, so it arrives every
 * morning whatever model is up (the model is the brain, not the plumbing).
 * Nothing is sent on an empty day: an empty digest is spam.
 */

import { dayLabel, formatTime, todayIn } from '@bitbaum/whenkit';
import { SITE_URL } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { type AgendaItem, daySpan, readAgendaBetween } from '@/services/planner/calendar';
import { plannerZone } from '@/services/planner/zone';
import { APP_LOCALE } from '@/utils/locale';
import { instantToWallTime } from '@/utils/timezone';
import type { OwnerNotice } from '@/services/loki/notify-owner';

/** Whose clock when a person never set one: OrangeCat's people are mostly in Switzerland. */
export const FALLBACK_ZONE = 'Europe/Zurich';
/** Lines shown at most; the rest is "+N more" and the button. */
const LINES_MAX = 8;

export interface DayDigest {
  /** "Today: 3 in your calendar, 1 to do". */
  title: string;
  /** One line per thing, in time order. */
  lines: string[];
  /** The day it is for, in the person's clock (also the dedupe key). */
  day: string;
}

const isTask = (i: AgendaItem) => i.source === 'task' || i.source === 'reminder';

function timeOf(item: AgendaItem, zone: string): string {
  if (item.allDay || item.start.length === 10) {
    return 'All day';
  }
  return formatTime(instantToWallTime(item.start, zone).slice(11, 16), APP_LOCALE);
}

function lineOf(item: AgendaItem, zone: string): string {
  if (isTask(item)) {
    return `${item.source === 'reminder' ? 'Reminder' : 'To do'}: ${item.title}`;
  }
  const where = item.location ? ` · ${item.location}` : '';
  const from = item.calendarName ? ` (${item.calendarName})` : '';
  return `${timeOf(item, zone)} ${item.title}${where}${from}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The digest from what was read, or null when the day is empty. Pure.
 * `items` are today's agenda; `overdue` are titles of tasks already late.
 */
export function composeDayDigest(
  items: readonly AgendaItem[],
  overdue: readonly string[],
  zone: string,
  today: string
): DayDigest | null {
  // The agenda keeps what is still running from yesterday; an all-day entry
  // only counts on its own day.
  const onToday = (i: AgendaItem) =>
    !i.allDay ||
    (i.start.length === 10 ? i.start : instantToWallTime(i.start, zone).slice(0, 10)) === today;
  const events = items.filter(i => !isTask(i) && onToday(i));
  const due = items.filter(isTask);
  if (events.length === 0 && due.length === 0 && overdue.length === 0) {
    return null;
  }
  const parts = [
    events.length > 0 ? `${plural(events.length, 'thing', 'things')} in your calendar` : null,
    due.length > 0 ? `${due.length} to do` : null,
    overdue.length > 0 ? `${overdue.length} overdue` : null,
  ].filter(Boolean);
  const all = [
    ...events.map(i => lineOf(i, zone)),
    ...due.map(i => lineOf(i, zone)),
    ...overdue.map(t => `Overdue: ${t}`),
  ];
  const lines =
    all.length > LINES_MAX
      ? [...all.slice(0, LINES_MAX - 1), `+${all.length - (LINES_MAX - 1)} more`]
      : all;
  const label = dayLabel(today, { locale: APP_LOCALE, today });
  return { title: `${label.relative ?? label.long}: ${parts.join(', ')}`, lines, day: today };
}

/** The digest as a Telegram notice through Loki: the lines, and the calendar one tap away. Pure. */
export function dayDigestNotice(d: DayDigest): OwnerNotice {
  return {
    source: 'cat',
    title: d.title,
    body: d.lines.join('\n'),
    action: { label: 'Open calendar', path: ROUTES.DASHBOARD.CALENDAR },
    urgency: 'today',
    key: `cat-brief:day:${d.day}`,
  };
}

/** The digest as the Cat's message in Messages: the lines, and the calendar a tap away. Pure. */
export function dayDigestMessage(d: DayDigest, siteUrl: string = SITE_URL): string {
  return [
    d.title,
    '',
    ...d.lines,
    '',
    `Your calendar: ${siteUrl.replace(/\/$/, '')}${ROUTES.DASHBOARD.CALENDAR}`,
    'Reply here to change anything.',
  ].join('\n');
}

/** Read one person's day and compose it. Never throws; null on an empty day or a failed read. */
export async function readDayDigest(
  admin: AnySupabaseClient,
  userId: string,
  overdue: readonly string[],
  now: Date = new Date()
): Promise<DayDigest | null> {
  try {
    const zone = (await plannerZone(admin, userId, null)) ?? FALLBACK_ZONE;
    const today = todayIn(zone, now);
    const span = daySpan(today, today, zone);
    if (!span) {
      return null;
    }
    const agenda = await readAgendaBetween(admin, userId, span.from, span.until);
    return composeDayDigest(agenda.items, overdue, zone, today);
  } catch {
    return null;
  }
}
