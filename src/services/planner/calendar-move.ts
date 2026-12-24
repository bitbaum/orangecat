/**
 * Move or change one of the person's own calendar entries: a new start, and
 * with it a new end, length, title or place.
 *
 * Only an own entry (the `calendar` source: written by the person, their Cat
 * or one of their bots) can be changed here. What comes from somewhere else
 * (a linked iCal calendar, Google, a booking, an event, a to-do) belongs to
 * that place; asked to move one, the answer says where it is changed.
 *
 * Like removal, the write is filtered to the person's own rows as well as
 * guarded by row-level security: a routine runs with the service-role
 * client, where row-level security does not.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import {
  AGENDA_DAYS_MAX,
  isWholeDay,
  parseWhen,
  readAgenda,
  type AgendaDeps,
  type AgendaItem,
} from './calendar';
import type { PlannerOutcome } from './tasks';
import { wallText, whenText } from './when-text';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = 'id, title, starts_at, ends_at, all_day, location';

interface EntryRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
}

export interface MoveOptions {
  zone?: string | null;
  now?: Date;
  /** The outside readers, replaceable in a test. */
  deps?: AgendaDeps;
}

const clean = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

/** Where an entry that is not the person's own is changed, in one sentence. Pure. */
export function whereToChange(item: AgendaItem): string {
  const name = `"${item.title}"`;
  switch (item.source) {
    case 'google':
      return `${name} comes from your Google calendar. Change it in Google Calendar; the change shows here on its own.`;
    case 'linked':
      return `${name} comes from your linked ${item.calendarName ? `${item.calendarName} ` : ''}calendar. Change it in the app that calendar belongs to; the change shows here on its own.`;
    case 'booking':
      return `${name} is a booking. Its time is changed on the booking itself${item.href ? `: ${item.href}` : ''}.`;
    case 'event':
      return `${name} is an event. Its time is changed on the event's page by whoever hosts it${item.href ? `: ${item.href}` : ''}.`;
    case 'task':
    case 'reminder':
      return `${name} is on your to-do list, not in your calendar. Change its due time as a task (update_task).`;
    default:
      return `${name} cannot be changed here.`;
  }
}

/**
 * The own entry an `entry_id` names. An entry from elsewhere has no
 * entry_id, so a model may pass its title instead: that finds the own entry
 * of that name, or says where the other one is changed.
 */
async function findEntry(
  supabase: AnySupabaseClient,
  userId: string,
  ref: string,
  opts: MoveOptions
): Promise<{ row: EntryRow } | { error: string }> {
  const missing = { error: 'No such entry in your calendar.' };
  let id = ref;
  if (!UUID.test(ref)) {
    const agenda = await readAgenda(
      supabase,
      userId,
      AGENDA_DAYS_MAX,
      opts.now ?? new Date(),
      opts.deps
    );
    const wanted = ref.toLowerCase();
    const named = agenda.items.filter(i => i.title.trim().toLowerCase() === wanted);
    const own = named.find(i => i.source === 'calendar' && i.id);
    if (!own) {
      return named[0] ? { error: whereToChange(named[0]) } : missing;
    }
    id = own.id as string;
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .select(COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .limit(1);
  const row = !error && Array.isArray(data) ? (data[0] as EntryRow | undefined) : undefined;
  return row ? { row } : missing;
}

/**
 * Move one own entry. With a new start and no end or length, it keeps the
 * length it had. A time with no offset is the person's wall clock, as when
 * an entry is added.
 */
export async function moveCalendarEntry(
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  opts: MoveOptions = {}
): Promise<PlannerOutcome> {
  const ref = typeof params.entry_id === 'string' ? params.entry_id.trim().slice(0, 200) : '';
  if (!ref) {
    return {
      success: false,
      error: 'An entry is moved by the entry_id the calendar shows beside it.',
    };
  }
  const zone = opts.zone ?? null;
  const startText = typeof params.start === 'string' ? params.start.trim() : '';
  const { now } = opts;
  const newStart = startText ? parseWhen(startText, zone, { now }) : null;
  if (startText && !newStart) {
    return {
      success: false,
      error:
        'The new "start" needs a date and time such as 2026-11-16T09:00, or a date alone for a whole day.',
    };
  }
  const title = clean(params.title, 200);
  const location = clean(params.location, 300);
  const minutes = Math.round(Number(params.minutes));
  const length =
    Number.isFinite(minutes) && minutes >= 5 && minutes <= 24 * 60 ? minutes * 60_000 : null;
  const newEnd = parseWhen(params.end, zone, { now });
  if (!newStart && !newEnd && !length && !title && !location) {
    return {
      success: false,
      error: 'Say what changes: a new start, end, length, title or place.',
    };
  }

  const found = await findEntry(supabase, userId, ref, opts);
  if ('error' in found) {
    return { success: false, error: found.error };
  }
  const { row } = found;
  // "Move it to 10" is ten on the entry's own day, and an end said as a time
  // alone comes after the start; only now is it known which day that is.
  const dayStart = parseWhen(wallText(row.starts_at, zone).slice(0, 10), zone);
  const onItsDay = dayStart ? new Date(Date.parse(dayStart) - 1) : undefined;
  const startsAt =
    (newStart && parseWhen(startText, zone, { now, after: onItsDay })) ?? row.starts_at;
  const kept =
    row.ends_at && Date.parse(row.ends_at) >= Date.parse(row.starts_at)
      ? Date.parse(row.ends_at) - Date.parse(row.starts_at)
      : null;
  const endsAt =
    parseWhen(params.end, zone, { now, after: new Date(startsAt) }) ??
    (length !== null
      ? new Date(Date.parse(startsAt) + length).toISOString()
      : kept !== null
        ? new Date(Date.parse(startsAt) + kept).toISOString()
        : null);
  if (endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
    return { success: false, error: 'It cannot end before it starts.' };
  }
  const allDay = startText ? isWholeDay(startText) : row.all_day;

  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_ENTRIES)
    .update({
      starts_at: startsAt,
      ends_at: endsAt,
      all_day: allDay,
      ...(title ? { title } : {}),
      ...(location ? { location } : {}),
    })
    .eq('id', row.id)
    .eq('user_id', userId)
    .select(COLUMNS);
  const moved = !error && Array.isArray(data) ? (data[0] as EntryRow | undefined) : undefined;
  if (!moved) {
    return { success: false, error: 'That entry could not be changed just now.' };
  }
  return {
    success: true,
    data: {
      ...moved,
      entry_id: moved.id,
      displayMessage: `${newStart ? 'Moved' : 'Changed'} in your calendar: "${moved.title}" to ${whenText(moved.starts_at, moved.all_day, zone)} [entry_id: ${moved.id}]`,
    },
  };
}
