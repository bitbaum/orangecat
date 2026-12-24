/**
 * The Cat writes an entry the person plainly asked for, in code, before the
 * model answers (calendar-intent.ts says when a message is such an ask).
 * The model is then told what was added, so all it has to do is confirm it;
 * it is also told not to add it again, since it holds calendar_add too.
 *
 * Only where the person's own Cat permission allows calendar_add (on by
 * default, like every action on their own things). Never throws: a write
 * that cannot happen leaves the turn to the model.
 */

import { dayLabel, formatTime, todayIn } from '@bitbaum/whenkit';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { CatPermissionService } from '@/services/cat/permission-service';
import { APP_LOCALE } from '@/utils/locale';
import { logger } from '@/utils/logger';
import { addCalendarEntry } from './calendar';
import { calendarWriteIntent, entryParams, type CalendarEntryAsk } from './calendar-intent';
import { titleWithLinks } from './quick-add';
import { whenText } from './when-text';
import { FALLBACK_ZONE, plannerZone } from './zone';
import { wallTimeToUtc } from '@/utils/timezone';

export interface ChatWrite {
  /** What goes in front of the model. */
  block: string;
  /** What was written, for the check that the answer says only what happened. */
  evidence: string[];
  /** The sentence for the person when no model answers: what was done, in plain words. */
  reply: string;
}

interface StoredEntry {
  id?: string;
  title?: string;
  starts_at?: string;
  ends_at?: string | null;
  all_day?: boolean;
  location?: string | null;
}

/**
 * What differs between the entry asked for and the row that was stored, or
 * null when they agree on title, start, end and place. "Added" is only said
 * for a row that passes. Pure.
 */
export function differs(
  entry: CalendarEntryAsk,
  row: StoredEntry | undefined,
  zone: string
): string | null {
  if (!row) {
    return 'nothing came back';
  }
  const wrong: string[] = [];
  if ((row.title ?? '').trim() !== titleWithLinks(entry)) {
    wrong.push('title');
  }
  if (entry.time && entry.day) {
    const start = wallTimeToUtc(`${entry.day}T${entry.time}`, zone);
    if (!start || Date.parse(row.starts_at ?? '') !== Date.parse(start)) {
      wrong.push('start');
    }
    const end = entry.endTime
      ? wallTimeToUtc(`${entry.day}T${entry.endTime}`, zone)
      : start && new Date(Date.parse(start) + (entry.minutes ?? 60) * 60_000).toISOString();
    if (!end || !row.ends_at || Date.parse(row.ends_at) !== Date.parse(end)) {
      wrong.push('end');
    }
  }
  if ((entry.place ?? null) !== (row.location ?? null)) {
    wrong.push('location');
  }
  return wrong.length ? wrong.join(', ') : null;
}

export async function writeCalendarFromChat(
  supabase: AnySupabaseClient,
  userId: string,
  message: string,
  offeredZone: string | null | undefined,
  now: Date = new Date()
): Promise<ChatWrite | null> {
  try {
    const zone = (await plannerZone(supabase, userId, offeredZone)) ?? FALLBACK_ZONE;
    const today = todayIn(zone, now);
    const entry = calendarWriteIntent(message, today);
    if (!entry) {
      return null;
    }
    const check = await new CatPermissionService(supabase).checkPermission(userId, 'calendar_add');
    if (!check.allowed) {
      return null;
    }
    const added = await addCalendarEntry(supabase, userId, entryParams(entry), {
      madeBy: 'cat',
      zone: entry.zone ?? zone,
    });
    const row = added.data as StoredEntry | undefined;
    const mismatch = added.success ? differs(entry, row, entry.zone ?? zone) : null;
    if (mismatch) {
      logger.warn('calendar write from chat did not match', { mismatch }, 'PlannerChatWrite');
    }
    // The day and time as the person said them, in their own words' zone.
    const day = dayLabel(entry.day ?? today, { locale: APP_LOCALE, today });
    const when = `${day.relative ? `${day.relative.toLowerCase()}, ` : ''}${day.long}${
      entry.time
        ? ` at ${formatTime(entry.time, APP_LOCALE)}${
            entry.endTime ? `–${formatTime(entry.endTime, APP_LOCALE)}` : ''
          }${entry.zone ? ` (${entry.zone})` : ''}`
        : ''
    }${entry.place ? `, ${entry.place}` : ''}`;
    const reply = mismatch
      ? `I tried to add "${entry.title}" to your calendar, but what was saved differs from what you asked (${mismatch}). Please check your calendar.`
      : added.success
        ? `Added to your calendar: ${entry.title}, ${when}.`
        : `I could not add that to your calendar: ${added.error ?? 'no reason given'}.`;
    const said = mismatch
      ? `The calendar entry was written but does not match the request (${mismatch}).`
      : added.success
        ? `Added to their calendar just now: "${entry.title}", ${when}${
            entry.time && !entry.endTime ? `, for ${entry.minutes ?? 60} minutes` : ''
          } [entry_id: ${row?.id ?? ''}; starts ${whenText(row?.starts_at ?? '', !entry.time, zone)}].`
        : `Their calendar could not be written just now: ${added.error ?? 'no reason given'}.`;
    return {
      block: [
        '## Done just now, for this message',
        said,
        added.success && !mismatch
          ? 'Confirm it in one short sentence, with the day and time in the words written above (not as a date like 2026-11-20). Do not call calendar_add for it again. If the day or time looks wrong to you, say so and offer to change it.'
          : 'Say so in one plain sentence; nothing was added.',
      ].join('\n\n'),
      evidence: [said, reply],
      reply,
    };
  } catch (error) {
    logger.warn('calendar write from chat failed', { error }, 'PlannerChatWrite');
    return null;
  }
}
