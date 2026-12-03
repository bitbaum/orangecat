/**
 * A person's own calendar, and the one agenda everything is read from.
 *
 * An entry is theirs: they typed it, or their Cat or one of their bots wrote
 * it for them (`made_by` says which). The agenda is the answer to "what do I
 * have next week": their own entries, the tasks and reminders that fall due,
 * and, where they connected one, their Google calendar. One list in time
 * order, so no model has to know there were three places to look.
 *
 * Every write checks the row is the person's own: a routine runs with the
 * service-role client, where row-level security does not.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { listCalendarEvents } from '@/services/connectors/google-read';
import { readCommitments } from './commitments';
import { readLinkedCalendars } from './feeds';
import { getGoogleConnection } from '@/services/google/connection';
import { hasUtcOffset, instantToWallTime, isValidTimeZone, wallTimeToUtc } from '@/utils/timezone';
import type { PlannerOutcome } from './tasks';
import { parseReminderDate } from './when';

export const AGENDA_DAYS_DEFAULT = 7;
export const AGENDA_DAYS_MAX = 62;
const ENTRIES_MAX = 200;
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
  /** An instant, or YYYY-MM-DD for an all-day entry from outside. */
  start: string;
  end?: string | null;
  allDay: boolean;
  location?: string | null;
  /** Who wrote an own entry: 'me', 'cat', or a bot's id. */
  madeBy?: string;
  /** The name a linked calendar was given ("Work", "Family"). */
  calendarName?: string;
  /** The page that acts on it: a booking to answer, an event to open. */
  href?: string;
}

/** How many days ahead, from what was asked: 1 to 62, a week when unsaid. Pure. */
export function agendaDays(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, AGENDA_DAYS_MAX) : AGENDA_DAYS_DEFAULT;
}

/**
 * A time as a person or a model writes it, as an instant. "2026-11-16T09:00"
 * with no offset is the wall clock in the person's zone, not UTC: nine in
 * Zürich is not nine in London. Pure.
 */
export function parseWhen(value: unknown, zone: string | null): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(text) && !hasUtcOffset(text)) {
    const wall = text.length === 10 ? `${text}T00:00` : text.replace(' ', 'T').slice(0, 16);
    return zone && isValidTimeZone(zone) ? wallTimeToUtc(wall, zone) : `${wall}:00.000Z`;
  }
  return parseReminderDate(text);
}

const clean = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

const TWIN_WINDOW_MS = 10 * 60_000;
const TWIN_SPAN_MS = 2 * 3_600_000;

/**
 * An entry of theirs with this title, made in the last minutes, starting
 * within two hours of this one (a model that forgot the zone is an hour off).
 */
async function recentTwin(
  supabase: AnySupabaseClient,
  userId: string,
  title: string,
  startsAt: string
): Promise<{
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
} | null> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .select('id, title, starts_at, ends_at, all_day, location')
    .eq('user_id', userId)
    .gte('created_at', new Date(Date.now() - TWIN_WINDOW_MS).toISOString())
    .limit(20);
  const rows = Array.isArray(data)
    ? (data as Array<{
        id: string;
        title: string;
        starts_at: string;
        ends_at: string | null;
        all_day: boolean;
        location: string | null;
      }>)
    : [];
  const same = (t: string) => t.trim().toLowerCase() === title.trim().toLowerCase();
  return (
    rows.find(
      r => same(r.title) && Math.abs(Date.parse(r.starts_at) - Date.parse(startsAt)) <= TWIN_SPAN_MS
    ) ?? null
  );
}

/** Put something in the person's calendar. `madeBy`: 'me', 'cat', or a bot's id. */
export async function addCalendarEntry(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: { madeBy?: string; zone?: string | null } = {}
): Promise<PlannerOutcome> {
  const title = clean(params.title, 200);
  if (!title) {
    return { success: false, error: 'A calendar entry needs a title.' };
  }
  // A zone named with the entry ("12:00 Zurich time") is the one its clock is in.
  const named = typeof params.zone === 'string' ? params.zone.trim() : '';
  const zone = (isValidTimeZone(named) ? named : null) ?? opts.zone ?? null;
  const startsAt = parseWhen(params.start, zone);
  if (!startsAt) {
    return {
      success: false,
      error:
        'A calendar entry needs "start": a date and time such as 2026-11-16T09:00, or a date alone for a whole day. Ask the user when.',
    };
  }
  // "For 30 minutes" is how people say an end; nobody types an end time.
  const minutes = Math.round(Number(params.minutes));
  const endsAt =
    parseWhen(params.end, zone) ??
    (Number.isFinite(minutes) && minutes >= 5 && minutes <= 24 * 60
      ? new Date(Date.parse(startsAt) + minutes * 60_000).toISOString()
      : null);
  if (endsAt && endsAt < startsAt) {
    return { success: false, error: 'It cannot end before it starts.' };
  }
  const allDay =
    params.all_day === true ||
    params.all_day === 'true' ||
    (typeof params.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.start.trim()));
  const location = clean(params.location, 300);
  // The Cat's code and the model both hold calendar_add: the same entry
  // asked for twice in one turn is one entry, not two.
  const twin = await recentTwin(supabase, userId, title, startsAt);
  if (twin) {
    return {
      success: true,
      data: {
        ...twin,
        displayMessage: `Already in your calendar: "${title}" on ${whenText(twin.starts_at, allDay, zone)} [entry_id: ${twin.id}]`,
      },
    };
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .insert({
      user_id: userId,
      title,
      starts_at: startsAt,
      ends_at: endsAt,
      all_day: allDay,
      location,
      notes: clean(params.notes, 2000),
      made_by: (opts.madeBy ?? 'me').slice(0, 64),
    })
    .select('id, title, starts_at, ends_at, all_day, location')
    .single();
  if (error) {
    return { success: false, error: 'That could not be added to your calendar just now.' };
  }
  const row = data as { id: string; starts_at: string };
  return {
    success: true,
    data: {
      ...(data as Record<string, unknown>),
      displayMessage: `Added to your calendar: "${title}" on ${whenText(row.starts_at, allDay, zone)} [entry_id: ${row.id}]`,
    },
  };
}

/**
 * Take an own entry out. An id that is not this person's entry removes nothing.
 * Moving or changing one is calendar-move.ts (`calendar_move`).
 */
export async function removeCalendarEntry(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>
): Promise<PlannerOutcome> {
  const id = typeof params.entry_id === 'string' ? params.entry_id.trim() : '';
  if (!UUID.test(id)) {
    return {
      success: false,
      error: 'An entry is removed by the entry_id the calendar shows beside it.',
    };
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('title');
  const gone = !error && Array.isArray(data) ? (data[0] as { title?: string } | undefined) : null;
  if (!gone) {
    return { success: false, error: 'No such entry in your calendar.' };
  }
  return {
    success: true,
    data: { entry_id: id, displayMessage: `Removed from your calendar: "${gone.title ?? ''}"` },
  };
}

export interface Agenda {
  days: number;
  items: AgendaItem[];
  /** Why the Google calendar is not in the list, when it was meant to be. */
  googleNote: string | null;
}

interface EntryRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  made_by: string;
}
interface TaskRow {
  id: string;
  title: string;
  due_date: string;
  is_reminder: boolean;
}

async function ownEntries(
  supabase: AnySupabaseClient,
  userId: string,
  now: Date,
  until: string
): Promise<EntryRow[]> {
  try {
    const { data } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
      .select('id, title, starts_at, ends_at, all_day, location, made_by')
      .eq('user_id', userId)
      // Still running counts: an entry that started this morning is on today.
      .gte('starts_at', new Date(now.getTime() - DAY_MS).toISOString())
      .lte('starts_at', until)
      .order('starts_at', { ascending: true })
      .limit(ENTRIES_MAX);
    return (data ?? []) as unknown as EntryRow[];
  } catch {
    return [];
  }
}

async function dueTasks(
  supabase: AnySupabaseClient,
  userId: string,
  from: string,
  until: string
): Promise<TaskRow[]> {
  try {
    const { data } = await supabase
      .from(DATABASE_TABLES.TASKS)
      .select('id, title, due_date, is_reminder')
      .eq('created_by', userId)
      .eq('is_completed', false)
      .eq('is_archived', false)
      .gte('due_date', from)
      .lte('due_date', until)
      .order('due_date', { ascending: true })
      .limit(ENTRIES_MAX);
    return (data ?? []) as unknown as TaskRow[];
  } catch {
    return [];
  }
}

/** The outside readers, replaceable in a test. */
export interface AgendaDeps {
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
  const lastMidnight = parseWhen(toDay, zone);
  return from && lastMidnight
    ? { from: new Date(from), until: new Date(Date.parse(lastMidnight) + DAY_MS) }
    : null;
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
  const until = new Date(fromDate.getTime() + span * DAY_MS);
  const [entries, tasks, google, linked, commitments] = await Promise.all([
    ownEntries(supabase, userId, fromDate, until.toISOString()),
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
  const scheduled = new Set(entries.map(e => sameSlot(e.title, e.starts_at)));
  const items: AgendaItem[] = [
    ...entries
      .filter(e => Date.parse(e.ends_at ?? e.starts_at) >= fromDate.getTime() || e.all_day)
      .map(e => ({
        source: 'calendar' as const,
        id: e.id,
        title: e.title,
        start: e.starts_at,
        end: e.ends_at,
        allDay: e.all_day,
        location: e.location,
        madeBy: e.made_by,
      })),
    // A to-do given a time from its free times is an entry at that minute
    // too (when-to-do.ts); show it once, as the entry, not twice.
    ...tasks
      .filter(t => !scheduled.has(sameSlot(t.title, t.due_date)))
      .map(t => ({
        source: t.is_reminder ? ('reminder' as const) : ('task' as const),
        id: t.id,
        title: t.title,
        start: t.due_date,
        allDay: false,
      })),
    ...google.items,
    ...linked.items,
    ...commitments,
  ].sort((a, b) => at(a) - at(b));
  const notes = [google.note, ...linked.notes].filter(Boolean);
  return { days: span, items, googleNote: notes.length > 0 ? notes.join(' ') : null };
}

/** One key for "this title at this minute", to show a scheduled to-do once. Pure. */
export function sameSlot(title: string, start: string | null | undefined): string {
  const t = Date.parse(start ?? '');
  return `${title.trim().toLowerCase()}@${Number.isFinite(t) ? Math.floor(t / 60_000) : start}`;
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
              end: e.end?.dateTime ?? null,
              allDay: !e.start?.dateTime,
              location: e.location ?? null,
            },
          ]
        : [];
    }),
  };
}

/** A moment in the person's own clock, or in UTC and labelled so when their zone is unknown. Pure. */
export function whenText(start: string, allDay: boolean, zone: string | null): string {
  if (start.length === 10) {
    return `${start} (all day)`;
  }
  const local = zone && isValidTimeZone(zone);
  const wall = local ? instantToWallTime(start, zone) : start.slice(0, 16);
  const day = wall.slice(0, 10);
  if (allDay) {
    return `${day} (all day)`;
  }
  return `${day} ${wall.slice(11, 16)}${local ? '' : ' UTC'}`;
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
  const lines = agenda.items.map(i => {
    const end =
      i.end && !i.allDay && i.start.length > 10
        ? ` to ${whenText(i.end, false, zone).slice(11)}`
        : '';
    const id =
      i.id && i.source === 'calendar' ? ` [entry_id: ${i.id}]` : i.id ? ` [task_id: ${i.id}]` : '';
    const link = i.href ? ` (${i.href})` : '';
    const from = i.calendarName ? ` · ${i.calendarName} calendar` : SOURCE_WORD[i.source];
    const when = whenText(i.start, i.allDay, zone);
    // Worked out here, not left to a model to notice: a start in the small
    // hours ("Visit Anja, Monday p.m." at 02:00, live 2026-11-15) and an
    // entry that cannot be changed from OrangeCat.
    const hour = !i.allDay && i.start.length > 10 ? Number(when.slice(11, 13)) : NaN;
    const odd = hour >= 0 && hour < 6 ? ' · starts in the small hours, check the time' : '';
    const readOnly = READ_ONLY_SOURCES.has(i.source) ? ' · read-only here' : '';
    return `- ${when}${end} · ${i.title}${i.location ? ` · ${i.location}` : ''}${from}${odd}${readOnly}${id}${link}`;
  });
  return [
    lines.length > 0
      ? `${lines.length} in your calendar for ${span}${zone && isValidTimeZone(zone) ? ` (times in ${zone})` : ''}:`
      : `Nothing in your calendar for ${span}.`,
    ...lines,
    ...(agenda.googleNote ? [agenda.googleNote] : []),
  ].join('\n');
}
