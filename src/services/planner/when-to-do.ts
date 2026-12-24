/**
 * "When will I do it?" for a to-do: the next times that are actually free in
 * the person's calendar, before the to-do's deadline.
 *
 * The owner, 2026-11-15: a to-do is something you mean to do without knowing
 * exactly when, but it should not float. "Go to the post office to pick up a
 * parcel" has a real deadline, and since OrangeCat sees the calendar it
 * should say when it fits, so one tap turns it into an hour.
 *
 * Free time is the booking page's own rule (domain/scheduling/free.ts):
 * a start is offered only when the whole stretch fits between what is
 * already there. Pure, except `readTimesForTask`.
 */
import { addDays, dayLabel, formatTime, todayIn } from '@bitbaum/whenkit';
import type { DailyHours } from '@bitbaum/whenkit';
import { freeStarts, type Busy } from '@/domain/scheduling/free';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { APP_LOCALE } from '@/utils/locale';
import { instantToWallTime, wallTimeToUtc } from '@/utils/timezone';
import { DATABASE_TABLES } from '@/config/database-tables';
import { fromTable } from '@/lib/supabase/untyped';
import { addCalendarEntry, type AgendaItem, daySpan, readAgendaBetween } from './calendar';
import { updateTask } from './tasks';

/** When a person plans their own errands, unless they say otherwise. */
export const PLANNING_HOURS: DailyHours = { start: '08:00', end: '20:00' };
/** How far ahead to look when a to-do has no deadline. */
const LOOK_AHEAD_DAYS = 7;
/** Offered at most. */
const SUGGESTIONS = 3;

export interface TimeSuggestion {
  /** The local start, "2026-11-16T09:00", in the person's zone. */
  start: string;
  /** "Tomorrow 9:00 AM". */
  label: string;
}

/** What is taken: timed entries and events, not to-dos (they have no length). */
export function busyOf(items: readonly AgendaItem[]): Busy[] {
  return items
    .filter(i => i.source !== 'task' && i.source !== 'reminder' && !i.allDay && i.start.length > 10)
    .map(i => {
      const start = Date.parse(i.start);
      const end = i.end ? Date.parse(i.end) : start + 60 * 60_000;
      return { start, end: Math.max(end, start + 15 * 60_000) };
    });
}

/**
 * The first free start on each of the next days, until three are found or
 * the deadline passes; on the deadline day itself, up to three spread out.
 */
export function suggestTimes(input: {
  items: readonly AgendaItem[];
  now: Date;
  zone: string;
  /** The last day it can happen, in the person's clock. */
  deadlineDay?: string | null;
  minutes?: number;
  hours?: DailyHours;
}): TimeSuggestion[] {
  const today = todayIn(input.zone, input.now);
  const last =
    input.deadlineDay && input.deadlineDay >= today
      ? input.deadlineDay
      : addDays(today, LOOK_AHEAD_DAYS - 1);
  const busy = busyOf(input.items);
  const out: TimeSuggestion[] = [];
  for (let day = today; day <= last && out.length < SUGGESTIONS; day = addDays(day, 1)) {
    const starts = freeStarts({
      day,
      zone: input.zone,
      hours: input.hours ?? PLANNING_HOURS,
      lengthMinutes: input.minutes ?? 60,
      busy,
      nowMs: input.now.getTime(),
      noticeMinutes: 30,
    });
    // One a day, so the choice is between days; on the last day, a morning,
    // an afternoon and an evening when they are free.
    const picked = day === last && out.length === 0 ? spread(starts) : starts.slice(0, 1);
    for (const time of picked) {
      if (out.length >= SUGGESTIONS) {
        break;
      }
      const d = dayLabel(day, { locale: APP_LOCALE, today });
      out.push({
        start: `${day}T${time}`,
        label: `${d.relative ?? d.short} ${formatTime(time, APP_LOCALE)}`,
      });
    }
  }
  return out;
}

/** Up to three starts at least three hours apart. */
function spread(starts: readonly string[]): string[] {
  const out: string[] = [];
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  for (const t of starts) {
    if (out.length === 0 || minutes(t) - minutes(out[out.length - 1]) >= 180) {
      out.push(t);
    }
  }
  return out.slice(0, SUGGESTIONS);
}

/** Suggestions for one to-do, from the person's calendar. Never throws; [] when unknown. */
export async function readTimesForTask(
  supabase: AnySupabaseClient,
  userId: string,
  task: { dueDate: string | null },
  zone: string,
  now: Date = new Date()
): Promise<TimeSuggestion[]> {
  try {
    const today = todayIn(zone, now);
    const deadlineDay = task.dueDate ? instantToWallTime(task.dueDate, zone).slice(0, 10) : null;
    const lastDay =
      deadlineDay && deadlineDay >= today ? deadlineDay : addDays(today, LOOK_AHEAD_DAYS - 1);
    const span = daySpan(today, lastDay, zone);
    if (!span) {
      return [];
    }
    const agenda = await readAgendaBetween(supabase, userId, span.from, span.until, { zone });
    return suggestTimes({ items: agenda.items, now, zone, deadlineDay });
  } catch {
    return [];
  }
}

/** One of the person's own open to-dos, or null. */
async function ownTask(
  supabase: AnySupabaseClient,
  userId: string,
  taskId: string
): Promise<{ title: string; dueDate: string | null } | null> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.TASKS)
    .select('title, due_date')
    .eq('id', taskId)
    .eq('created_by', userId)
    .maybeSingle();
  const row = data as { title?: string; due_date?: string | null } | null;
  return row?.title ? { title: row.title, dueDate: row.due_date ?? null } : null;
}

/** Suggestions for one of the person's to-dos, or null when it is not theirs. */
export async function timesForOwnTask(
  supabase: AnySupabaseClient,
  userId: string,
  taskId: string,
  zone: string,
  now: Date = new Date()
): Promise<TimeSuggestion[] | null> {
  const task = await ownTask(supabase, userId, taskId);
  return task ? readTimesForTask(supabase, userId, task, zone, now) : null;
}

/**
 * Give a to-do its time: it goes in the calendar at `start` (local, in
 * `zone`) for `minutes`, and its due time becomes that start, so it leaves
 * "No date" and sits on that day in the list too.
 */
export async function scheduleTask(
  supabase: AnySupabaseClient,
  userId: string,
  input: { taskId: string; start: string; zone: string; minutes?: number }
): Promise<
  { ok: true; entryId: string | null } | { ok: false; error: string; notFound?: boolean }
> {
  const task = await ownTask(supabase, userId, input.taskId);
  if (!task) {
    return { ok: false, error: 'Task not found', notFound: true };
  }
  const due = wallTimeToUtc(input.start, input.zone);
  if (!due) {
    return { ok: false, error: 'That time could not be read.' };
  }
  const added = await addCalendarEntry(
    supabase,
    userId,
    { title: task.title, start: input.start, minutes: input.minutes ?? 60 },
    { madeBy: 'me', zone: input.zone }
  );
  if (!added.success) {
    return { ok: false, error: added.error ?? 'It could not be put in your calendar.' };
  }
  await updateTask(
    supabase,
    userId,
    { task_id: input.taskId, due_date: due },
    { zone: input.zone }
  );
  return { ok: true, entryId: (added.data as { id?: string } | undefined)?.id ?? null };
}
