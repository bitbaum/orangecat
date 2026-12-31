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
 *
 * It also looks three days ahead: what is in the calendar then gets one
 * line, "Hackathon on Saturday: get ready", and a link that opens the
 * to-do list on that entry, where one tap asks for the to-dos that prepare
 * for it. A calendar says when; the list says what; three days is enough
 * time to do something about it. The morning job never asks a model: the
 * platform's free keys are spent only when a person asks.
 *
 * Since 2026-12-31 it also opens with who is waiting for the person (a payer
 * to confirm, a buyer to answer, an order to send), from the needs-you list
 * (src/domain/needs-you), each with the link where it is settled.
 */

import { addDays, dayLabel, formatTime, todayIn } from '@bitbaum/whenkit';
import { SITE_URL } from '@/config/brand';
import { NEEDS_YOU_COPY } from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { type AgendaItem, daySpan, readAgendaBetween } from '@/services/planner/calendar';
import { FALLBACK_ZONE, plannerZone } from '@/services/planner/zone';
import { APP_LOCALE } from '@/utils/locale';
import { instantToWallTime } from '@/utils/timezone';
import type { OwnerNotice } from '@/services/loki/notify-owner';
import { READY_PARAM, readyParam, type PrepEntry } from '@/services/planner/prepare-shape';

/** Lines shown at most; the rest is "+N more" and the button. */
const LINES_MAX = 8;
/** How far ahead the morning looks for something to get ready for. */
export const READY_DAYS_AHEAD = 3;
/** Entries on that day offered at most. */
const READY_MAX = 2;

/** Somebody waits for the person: the sentence, and where it is settled. */
export interface WaitingLine {
  text: string;
  label: string;
  path: string;
}

/** Waiting lines shown at most; the rest are on Home. */
const WAITING_MAX = 3;

export interface DayDigest {
  /** "Today: 3 in your calendar, 1 to do". */
  title: string;
  /** One line per thing, in time order. */
  lines: string[];
  /** The day it is for, in the person's clock (also the dedupe key). */
  day: string;
  /** What is in the calendar READY_DAYS_AHEAD from now, to get ready for. */
  ready: PrepEntry[];
  /** Who waits for the person, most pressing first. */
  waiting: WaitingLine[];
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
  today: string,
  ready: readonly PrepEntry[] = [],
  waiting: readonly WaitingLine[] = []
): DayDigest | null {
  // The agenda keeps what is still running from yesterday; an all-day entry
  // only counts on its own days.
  const dayOf = (at: string) => (at.length === 10 ? at : instantToWallTime(at, zone).slice(0, 10));
  const onToday = (i: AgendaItem) =>
    !i.allDay || (dayOf(i.start) <= today && today <= dayOf(i.end ?? i.start));
  const events = items.filter(i => !isTask(i) && onToday(i));
  const due = items.filter(isTask);
  if (
    events.length === 0 &&
    due.length === 0 &&
    overdue.length === 0 &&
    ready.length === 0 &&
    waiting.length === 0
  ) {
    return null;
  }
  const parts = [
    waiting.length > 0 ? `${waiting.length} waiting for you` : null,
    events.length > 0 ? `${plural(events.length, 'thing', 'things')} in your calendar` : null,
    due.length > 0 ? `${due.length} to do` : null,
    overdue.length > 0 ? `${overdue.length} overdue` : null,
    ready.length > 0 ? `get ready for ${ready[0].title}` : null,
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
  return {
    title: `${label.relative ?? label.long}: ${parts.join(', ')}`,
    lines,
    day: today,
    ready: [...ready],
    waiting: waiting.slice(0, WAITING_MAX),
  };
}

/**
 * What to get ready for: the calendar's own entries on the day
 * READY_DAYS_AHEAD from today, not the tasks (those are already things to
 * do). Pure. Each entry is offered once, on that one morning.
 */
export function entriesToGetReadyFor(
  items: readonly AgendaItem[],
  zone: string,
  day: string
): PrepEntry[] {
  const dayOf = (i: AgendaItem) =>
    i.start.length === 10 ? i.start : instantToWallTime(i.start, zone).slice(0, 10);
  return items
    .filter(i => !isTask(i) && dayOf(i) === day)
    .slice(0, READY_MAX)
    .map(i => ({ title: i.title, day, time: timeOf(i, zone), location: i.location ?? null }));
}

/** The to-do list opened on one entry, ready to ask for what prepares for it. Pure. */
export function readyPath(entry: PrepEntry): string {
  return `${ROUTES.DASHBOARD.TASKS}?${READY_PARAM}=${encodeURIComponent(readyParam({ entry, todos: [] }))}`;
}

/** "Hackathon · Saturday: get ready" Pure. */
function readyLine(entry: PrepEntry, today: string): string {
  const label = dayLabel(entry.day, { locale: APP_LOCALE, today });
  return `Get ready: ${entry.title} · ${label.relative ?? label.long}`;
}

/** The digest as a Telegram notice through Loki: the lines, and the calendar one tap away. Pure. */
export function dayDigestNotice(d: DayDigest): OwnerNotice {
  const first = d.ready[0];
  const waits = d.waiting[0];
  return {
    source: 'cat',
    title: d.title,
    body: [
      ...d.waiting.map(w => NEEDS_YOU_COPY.morning(w.text)),
      ...d.lines,
      ...d.ready.map(e => readyLine(e, d.day)),
    ].join('\n'),
    // Somebody waiting comes before the calendar: the one button settles that.
    // With nothing else today, the one button is the thing to act on.
    action: waits
      ? { label: waits.label, path: waits.path }
      : first && d.lines.length === 0
        ? { label: 'Get ready', path: readyPath(first) }
        : { label: 'Open calendar', path: ROUTES.DASHBOARD.CALENDAR },
    urgency: 'today',
    key: `cat-brief:day:${d.day}`,
  };
}

/** The digest as the Cat's message in Messages: the lines, and the calendar a tap away. Pure. */
export function dayDigestMessage(d: DayDigest, siteUrl: string = SITE_URL): string {
  const site = siteUrl.replace(/\/$/, '');
  const ready = d.ready.flatMap(e => [readyLine(e, d.day), `${site}${readyPath(e)}`]);
  const waiting = d.waiting.flatMap(w => [NEEDS_YOU_COPY.morning(w.text), `${site}${w.path}`]);
  return [
    d.title,
    '',
    ...waiting,
    ...(waiting.length > 0 && d.lines.length > 0 ? [''] : []),
    ...d.lines,
    ...(ready.length > 0 ? [...(d.lines.length > 0 ? [''] : []), ...ready] : []),
    '',
    `Your calendar: ${site}${ROUTES.DASHBOARD.CALENDAR}`,
    'Reply here to change anything.',
  ].join('\n');
}

/** Read one person's day and compose it. Never throws; null on an empty day or a failed read. */
export async function readDayDigest(
  admin: AnySupabaseClient,
  userId: string,
  overdue: readonly string[],
  now: Date = new Date(),
  waiting: readonly WaitingLine[] = []
): Promise<DayDigest | null> {
  try {
    const zone = (await plannerZone(admin, userId, null)) ?? FALLBACK_ZONE;
    const today = todayIn(zone, now);
    const span = daySpan(today, today, zone);
    if (!span) {
      return null;
    }
    const agenda = await readAgendaBetween(admin, userId, span.from, span.until, { zone });
    const ahead = addDays(today, READY_DAYS_AHEAD);
    const aheadSpan = daySpan(ahead, ahead, zone);
    const later = aheadSpan
      ? await readAgendaBetween(admin, userId, aheadSpan.from, aheadSpan.until, { zone })
      : null;
    const ready = later ? entriesToGetReadyFor(later.items, zone, ahead) : [];
    return composeDayDigest(agenda.items, overdue, zone, today, ready, waiting);
  } catch {
    // A calendar that cannot be read does not hide who is waiting.
    return waiting.length > 0
      ? composeDayDigest([], overdue, FALLBACK_ZONE, todayIn(FALLBACK_ZONE, now), [], waiting)
      : null;
  }
}
