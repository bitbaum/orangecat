/**
 * Move or change one of the person's own calendar entries, said in words: a
 * new start, end, length, title, place, notes or repeat (entry-write.ts does it).
 *
 * Only an own entry (the `calendar` source: written by the person, their Cat
 * or one of their bots) can be changed here. What comes from somewhere else
 * (a linked iCal calendar, Google, a booking, an event, a to-do) belongs to
 * that place; asked to move one, the answer says where it is changed.
 *
 * One that repeats changes as a whole, and the answer says so.
 */

import type { AnySupabaseClient } from '@/lib/supabase/types';
import {
  AGENDA_DAYS_MAX,
  entryWhen,
  readAgenda,
  type AgendaDeps,
  type AgendaItem,
} from './calendar';
import { changeEntry, NO_SUCH_ENTRY, type EntryFields } from './entry-write';
import type { PlannerOutcome } from './tasks';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MoveOptions {
  zone?: string | null;
  now?: Date;
  /** Who writes: 'me', 'cat', or the id of a bot. */
  madeBy?: string | null;
  /** The outside readers, replaceable in a test. */
  deps?: AgendaDeps;
}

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
): Promise<{ id: string } | { error: string }> {
  if (UUID.test(ref)) {
    return { id: ref };
  }
  const agenda = await readAgenda(supabase, userId, AGENDA_DAYS_MAX, opts.now ?? new Date(), {
    zone: opts.zone,
    ...opts.deps,
  });
  const wanted = ref.toLowerCase();
  const named = agenda.items.filter(i => i.title.trim().toLowerCase() === wanted);
  const own = named.find(i => i.source === 'calendar' && i.id);
  return own?.id ? { id: own.id } : { error: named[0] ? whereToChange(named[0]) : NO_SUCH_ENTRY };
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
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
  const minutes = Number(params.minutes);
  const start = text(params.start);
  const fields: EntryFields = {
    title: text(params.title),
    start,
    end: text(params.end),
    ...(Number.isFinite(minutes) && minutes >= 5 && minutes <= 24 * 60 ? { minutes } : {}),
    where: text(params.location) ?? text(params.where),
    notes: text(params.notes),
    // Empty is an answer here: it stops repeating.
    ...(typeof params.repeats === 'string' ? { repeats: params.repeats } : {}),
  };
  if (Object.values(fields).every(v => v === undefined)) {
    return {
      success: false,
      error: 'Say what changes: a new start, end, length, title or place.',
    };
  }
  const found = await findEntry(supabase, userId, ref, opts);
  if ('error' in found) {
    return { success: false, error: found.error };
  }
  const changed = await changeEntry(supabase, userId, found.id, fields, {
    zone,
    now: opts.now,
    madeBy: opts.madeBy,
  });
  if (!changed.ok) {
    return { success: false, error: changed.error };
  }
  const { entry } = changed;
  return {
    success: true,
    data: {
      ...entry,
      entry_id: entry.id,
      displayMessage: `${start ? 'Moved' : 'Changed'} in your calendar: "${entry.title}" to ${entryWhen(entry, zone)}${entry.repeats ? ' (all of its days)' : ''} [entry_id: ${entry.id}]`,
    },
  };
}
