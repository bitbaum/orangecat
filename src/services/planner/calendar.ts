/**
 * A person's own calendar, and the one agenda everything is read from.
 *
 * An entry is theirs: they typed it, or their Cat or one of their bots wrote
 * it for them (`made_by` says which). The agenda is the answer to "what do I
 * have next week": their own entries, the tasks and reminders that fall due,
 * and, where they connected one, their Google calendar. One list in time
 * order, so no model has to know there were three places to look.
 *
 * The writing is entry-write.ts and the reading of own entries entry-read.ts,
 * which the pages and programs outside call too; here it is put into words.
 */

import { addDays } from '@bitbaum/whenkit';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { listCalendarEvents } from '@/services/connectors/google-read';
import { readCommitments } from './commitments';
import { readLinkedCalendars } from './feeds';
import { getGoogleConnection } from '@/services/google/connection';
import { isValidTimeZone } from '@/utils/timezone';
import type { PlannerOutcome } from './tasks';
import { duePartsOf } from './due';
import { readOwnItems } from './entry-read';
import type { CalendarEntry } from './entry-shape';
import { addEntry, changeEntry, NO_START, removeEntry } from './entry-write';
import type { Repeats } from './repeat';
import type { WordsFrom } from './result';
import { parseReminderDate, plainWhen, type WhenOptions } from './when';
import { knownDue, wallText, whenText } from './when-text';
import { handZone } from './zone';

export const AGENDA_DAYS_DEFAULT = 7;
export const AGENDA_DAYS_MAX = 62;
const TASKS_MAX = 1000;
const DAY_MS = 86_400_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Own entries, what falls due, a connected Google account, calendars linked
 * by their iCal address, and what the person is committed to in OrangeCat:
 * bookings (made or received) and events (hosted or signed up for).
 */
export type AgendaSource =
  'calendar' | 'task' | 'reminder' | 'google' | 'linked' | 'booking' | 'event';

export interface AgendaItem {
  source: AgendaSource;
  /** The row to change or remove; absent for what lives elsewhere. */
  id?: string;
  title: string;
  /** An instant, or YYYY-MM-DD for a whole day. */
  start: string;
  /** For a whole day, its last day, when it is not the first. */
  end?: string | null;
  allDay: boolean;
  location?: string | null;
  /** Who wrote an own entry: 'me', 'cat', or the id of a bot or a program. */
  madeBy?: string;
  /** The program's name, where somebody looked it up (makers.ts). */
  madeByName?: string;
  /** The name a linked calendar was given ("Work", "Family"). */
  calendarName?: string;
  /** Where a linked calendar is kept, which is where its entries are changed. */
  provider?: 'google' | 'apple' | 'outlook' | 'other';
  /** The page that acts on it: a booking to answer, an event to open. */
  href?: string;
  notes?: string | null;
  /** How often an own entry comes back; each time it happens is its own item. */
  repeats?: Repeats;
  /** Whose words an own entry is made of. */
  wordsFrom?: WordsFrom;
  updatedAt?: string | null;
}

/** How many days ahead, from what was asked: 1 to 62, a week when unsaid. Pure. */
export function agendaDays(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, AGENDA_DAYS_MAX) : AGENDA_DAYS_DEFAULT;
}

/**
 * A time as a person or a model writes it, as an instant. "2026-11-16T09:00"
 * with no offset is the wall clock in the person's zone, not UTC: nine in
 * Zürich is not nine in London. A date alone is its midnight. Pure.
 */
export function parseWhen(
  value: unknown,
  zone: string | null,
  at: Pick<WhenOptions, 'now' | 'after'> = {}
): string | null {
  return typeof value === 'string'
    ? parseReminderDate(value, {
        ...at,
        // No known zone is UTC here, and whenText labels it so.
        zone: isValidTimeZone(zone) ? zone : 'UTC',
        ...(isWholeDay(value) ? { dayAt: '00:00' } : {}),
      })
    : null;
}

/** "2026-11-16" and nothing more: a whole day. Pure. */
export function isWholeDay(value: unknown): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(plainWhen(value));
}

const said = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

const NEEDS_START =
  'A calendar entry needs "start": a date and time such as 2026-11-16T09:00, or a date alone for a whole day. Ask the user when.';

/** "Mon 2026-11-16 09:00, every Monday": when an entry is, for a confirmation. Pure. */
export function entryWhen(entry: CalendarEntry, zone: string | null): string {
  const last =
    entry.all_day && entry.end && entry.end !== entry.start
      ? ` to ${whenText(entry.end, true, zone)}`
      : '';
  const often = entry.repeats ? `, ${entry.repeats.words}` : '';
  return `${whenText(entry.start, entry.all_day, zone)}${last}${often}`;
}

/** Put something in the person's calendar. `madeBy`: 'me', 'cat', or a bot's id. */
export async function addCalendarEntry(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: { madeBy?: string; zone?: string | null; now?: Date } = {}
): Promise<PlannerOutcome> {
  // A zone named with the entry ("12:00 Zurich time") is the one its clock is in.
  const named = typeof params.zone === 'string' ? params.zone.trim() : '';
  const zone = (isValidTimeZone(named) ? named : null) ?? opts.zone ?? null;
  const start = said(params.start)?.trim() ?? '';
  const minutes = Number(params.minutes);
  const added = await addEntry(
    supabase,
    userId,
    {
      title: said(params.title),
      start,
      end: said(params.end),
      minutes: Number.isFinite(minutes) ? minutes : null,
      ...(params.all_day === true || params.all_day === 'true' ? { all_day: true } : {}),
      where: said(params.location) ?? said(params.where),
      notes: said(params.notes),
      repeats: said(params.repeats),
    },
    { ...opts, zone }
  );
  if (!added.ok) {
    const noStart = added.code === 'unreadable' ? !params.repeats : added.error === NO_START;
    return { success: false, error: noStart ? NEEDS_START : added.error };
  }
  const { entry } = added;
  return {
    success: true,
    data: {
      ...entry,
      displayMessage: `${added.already ? 'Already in' : 'Added to'} your calendar: "${entry.title}" on ${entryWhen(entry, zone)} [entry_id: ${entry.id}]`,
    },
  };
}

/**
 * Take an own entry out, or with `day` one day of a repeating one. An id that is not this person's entry removes nothing.
 * Moving or changing one is calendar-move.ts (`calendar_move`).
 */
export async function removeCalendarEntry(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: { zone?: string | null } = {}
): Promise<PlannerOutcome> {
  const id = said(params.entry_id)?.trim() ?? '';
  if (!UUID.test(id)) {
    return {
      success: false,
      error: 'An entry is removed by the entry_id the calendar shows beside it.',
    };
  }
  const day = said(params.day)?.trim();
  const removed = day
    ? await changeEntry(supabase, userId, id, { skip: day.slice(0, 10) }, opts)
    : await removeEntry(supabase, userId, id, opts);
  if (!removed.ok) {
    return { success: false, error: removed.error };
  }
  const { entry } = removed;
  const all = day
    ? ` on ${whenText(day.slice(0, 10), true, opts.zone ?? null)}`
    : entry.repeats
      ? `, all of it (${entry.repeats.words})`
      : '';
  return {
    success: true,
    data: {
      entry_id: id,
      entry,
      undo: removed.undo,
      displayMessage: `Removed from your calendar: "${entry.title}"${all}`,
    },
  };
}

export interface Agenda {
  days: number;
  items: AgendaItem[];
  /** What could not be read and why, when something could not. */
  googleNote: string | null;
  /** The instants it was read between. */
  span?: { from: string; until: string };
}

interface TaskRow {
  id: string;
  title: string;
  due_date: string;
  due_has_time?: boolean | null;
  is_reminder: boolean;
}

async function dueTasks(
  supabase: AnySupabaseClient,
  userId: string,
  from: string,
  until: string
): Promise<TaskRow[] | null> {
  try {
    const { data, error } = await fromTable(supabase, DATABASE_TABLES.TASKS)
      .select('id, title, due_date, due_has_time, is_reminder')
      .eq('created_by', userId)
      .eq('is_completed', false)
      .eq('is_archived', false)
      .gte('due_date', from)
      .lte('due_date', until)
      .order('due_date', { ascending: true })
      .limit(TASKS_MAX);
    return error ? null : ((data ?? []) as TaskRow[]).filter(t => knownDue(t.due_date));
  } catch {
    return null;
  }
}

/** Whose clock whole days are read on, and the outside readers, replaceable in a test. */
export interface AgendaDeps {
  /** The person's zone; looked up when not given. */
  zone?: string | null;
  google?: typeof readGoogleEvents;
  linked?: typeof readLinkedCalendars;
  commitments?: typeof readCommitments;
}

/** An agenda item's place in time, for sorting: a bare date counts from its midnight. */
const at = (item: AgendaItem) =>
  Date.parse(item.start.length === 10 ? `${item.start}T00:00:00Z` : item.start);

/** The person's next days, from every place they keep them. Never throws. */
export async function readAgenda(
  supabase: AnySupabaseClient,
  userId: string,
  daysAsked: unknown,
  now: Date = new Date(),
  deps: AgendaDeps = {}
): Promise<Agenda> {
  const days = agendaDays(daysAsked);
  const until = new Date(now.getTime() + days * DAY_MS);
  return { ...(await readAgendaBetween(supabase, userId, now, until, deps)), days };
}

/**
 * Two days as the instants they begin and end at in the person's clock:
 * from the first's midnight to the end of the second. Null when either is
 * not a day or they are the wrong way round. Pure.
 */
export function daySpan(
  fromDay: string,
  toDay: string,
  zone: string | null
): { from: Date; until: Date } | null {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(fromDay) || !day.test(toDay) || toDay < fromDay) {
    return null;
  }
  const from = parseWhen(fromDay, zone);
  // The next midnight, not 24 hours on: the day the clocks change is not that long.
  const until = parseWhen(addDays(toDay, 1), zone);
  return from && until ? { from: new Date(from), until: new Date(until) } : null;
}

/** How wide a span the calendar's month and week views may ask for at once. */
export const RANGE_DAYS_MAX = 45;

/**
 * Everything between two instants, past included: what a month or a week
 * view shows. An entry still running at `from` is in; a task already
 * ticked off is not. Never throws.
 */
export async function readAgendaBetween(
  supabase: AnySupabaseClient,
  userId: string,
  fromDate: Date,
  untilDate: Date,
  deps: AgendaDeps = {}
): Promise<Agenda> {
  const span = Math.min(
    RANGE_DAYS_MAX,
    Math.max(1, Math.ceil((untilDate.getTime() - fromDate.getTime()) / DAY_MS))
  );
  // The end asked for, not a multiple of 24 hours: the day the clocks go back has 25.
  const until = new Date(
    Math.min(
      Math.max(untilDate.getTime(), fromDate.getTime() + 1),
      fromDate.getTime() + RANGE_DAYS_MAX * DAY_MS + 3_600_000
    )
  );
  const zone = isValidTimeZone(deps.zone) ? deps.zone : await handZone(supabase, userId);
  const [entries, tasks, google, linked, commitments] = await Promise.all([
    readOwnItems(supabase, userId, fromDate, until, zone),
    dueTasks(supabase, userId, fromDate.toISOString(), until.toISOString()),
    (deps.google ?? readGoogleEvents)(userId, span, fromDate).catch(() => ({
      items: [],
      note: null,
    })),
    (deps.linked ?? readLinkedCalendars)(supabase, userId, fromDate, until).catch(() => ({
      items: [] as AgendaItem[],
      notes: [] as string[],
    })),
    (deps.commitments ?? readCommitments)(userId, fromDate, until).catch(() => [] as AgendaItem[]),
  ]);
  const scheduled = new Set((entries ?? []).map(e => sameSlot(e.title, e.start)));
  const items: AgendaItem[] = [
    ...(entries ?? []),
    // A to-do given a time from its free times is an entry at that minute
    // too (when-to-do.ts); show it once, as the entry, not twice.
    ...(tasks ?? [])
      .filter(t => !scheduled.has(sameSlot(t.title, t.due_date)))
      .map(t => {
        const due = duePartsOf(t.due_date, t.due_has_time, zone);
        return {
          source: t.is_reminder ? ('reminder' as const) : ('task' as const),
          id: t.id,
          title: t.title,
          // A day with no time is a day, not its last minute.
          start: due.time ? t.due_date : due.day,
          allDay: !due.time,
        };
      }),
    ...google.items,
    ...linked.items,
    ...commitments,
  ].sort((a, b) => at(a) - at(b));
  // An empty day because nothing could be read must not look like a free one.
  const notes = [
    entries ? null : 'Your own entries could not be read just now.',
    tasks ? null : 'Your to-dos could not be read just now.',
    google.note,
    ...linked.notes,
  ].filter(Boolean);
  return {
    days: span,
    items,
    googleNote: notes.length > 0 ? notes.join(' ') : null,
    span: { from: fromDate.toISOString(), until: until.toISOString() },
  };
}

/** One key for "this title at this minute", to show a scheduled to-do once. Pure. */
export function sameSlot(title: string, start: string | null | undefined): string {
  const t = Date.parse(start ?? '');
  return `${title.trim().toLowerCase()}@${Number.isFinite(t) ? Math.floor(t / 60_000) : start}`;
}

/** Google ends a whole-day event the day after; here it is its last day, when that is a later one. */
function lastDay(first: string | undefined, dayAfter: string | undefined): string | null {
  const last = first && dayAfter ? addDays(dayAfter, -1) : null;
  return last && first && last > first ? last : null;
}

/** The connected Google calendar as agenda items; nothing, silently, when none is connected. */
export async function readGoogleEvents(
  userId: string,
  days: number,
  now: Date
): Promise<{ items: AgendaItem[]; note: string | null }> {
  const connection = await getGoogleConnection(getAdminClient(), userId, now.getTime());
  if (!connection) {
    return { items: [], note: null };
  }
  const listed = await listCalendarEvents(connection.token, { days }, now);
  if (!listed.ok) {
    return { items: [], note: `Your Google calendar could not be read: ${listed.error}` };
  }
  return {
    note: null,
    items: listed.events.flatMap(e => {
      const start = e.start?.dateTime ?? e.start?.date;
      return start
        ? [
            {
              source: 'google' as const,
              title: e.summary || '(no title)',
              start,
              end: e.end?.dateTime ?? lastDay(e.start?.date, e.end?.date),
              allDay: !e.start?.dateTime,
              location: e.location ?? null,
            },
          ]
        : [];
    }),
  };
}

const SOURCE_WORD: Record<AgendaSource, string> = {
  calendar: '',
  task: ' · task due',
  reminder: ' · reminder',
  google: ' · Google calendar',
  linked: '',
  booking: ' · booking',
  event: ' · event',
};

/** Entries from another calendar: changed where they live. A booking or event links its own page. */
const READ_ONLY_SOURCES = new Set<AgendaSource>(['google', 'linked']);

/** The agenda as a model and a person both read it. Pure. */
export function agendaText(agenda: Agenda, zone: string | null): string {
  const span = agenda.days === 1 ? 'the next day' : `the next ${agenda.days} days`;
  const known = isValidTimeZone(zone);
  const lines = agenda.items.map(i => {
    const end =
      i.end && !i.allDay && i.start.length > 10
        ? ` to ${wallText(i.end, zone).slice(11)}${known ? '' : ' UTC'}`
        : i.end && i.allDay
          ? ` to ${whenText(i.end, true, zone)}`
          : '';
    const often = i.repeats ? ` · ${i.repeats.words}` : '';
    const id =
      i.id && i.source === 'calendar' ? ` [entry_id: ${i.id}]` : i.id ? ` [task_id: ${i.id}]` : '';
    const link = i.href ? ` (${i.href})` : '';
    const from = i.calendarName ? ` · ${i.calendarName} calendar` : SOURCE_WORD[i.source];
    const when = whenText(i.start, i.allDay, zone);
    // Worked out here, not left to a model to notice: a start in the small
    // hours ("Visit Anja, Monday p.m." at 02:00, live 2026-11-15) and an
    // entry that cannot be changed from OrangeCat.
    const hour =
      !i.allDay && i.start.length > 10 ? Number(wallText(i.start, zone).slice(11, 13)) : NaN;
    const odd = hour >= 0 && hour < 6 ? ' · starts in the small hours, check the time' : '';
    const readOnly = READ_ONLY_SOURCES.has(i.source) ? ' · read-only here' : '';
    return `- ${when}${end} · ${i.title}${i.location ? ` · ${i.location}` : ''}${often}${from}${odd}${readOnly}${id}${link}`;
  });
  return [
    lines.length > 0
      ? `${lines.length} in your calendar for ${span}${known ? ` (times in ${zone})` : ''}:`
      : `Nothing in your calendar for ${span}.`,
    ...lines,
    ...(agenda.googleNote ? [agenda.googleNote] : []),
  ].join('\n');
}
