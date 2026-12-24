/**
 * What a subscribed calendar is given: the person's own entries, the
 * bookings and events they are committed to, and, only when they switched it
 * on, their to-dos that have a day.
 */
import { SITE_URL } from '@/config/brand';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { sameSlot, type AgendaItem } from './calendar';
import { entryRowsTouching } from './entry-read';
import { instantsOf, timesOf, type EntryRow } from './entry-shape';
import type { FeedEvent } from './ics-write';
import { ruleText } from './repeat';
import { readTodos, TODOS_PER_PAGE_MAX } from './todo-read';
import type { Todo } from './todo-shape';

/** To-dos in one feed; more is not a calendar. */
const TODOS_MAX = 1000;

/** Pure. */
export function entryEvent(row: EntryRow, reader: string): FeedEvent {
  const t = timesOf(row, reader);
  const { start, end } = instantsOf(t);
  const allDay = t.time === null;
  return {
    uid: row.id,
    title: row.title,
    start: allDay ? t.day : start,
    // A whole day ends on its last day; its stored end is that day's midnight.
    end: allDay
      ? new Date(Date.parse(`${t.day}T00:00:00Z`) + t.moreDays * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : end,
    allDay,
    location: row.location ?? null,
    notes: row.notes ?? null,
    updatedAt: row.updated_at ?? row.starts_at,
    ...(t.rule
      ? {
          repeats: {
            rule: ruleText(t.rule),
            zone: t.zone,
            without: (row.skipped ?? []).map(day => (allDay ? day : instantsOf(t, day).start)),
          },
        }
      : {}),
  };
}

/** Null when they could not be read: an empty file would empty the person's phone. */
export async function entryEvents(
  admin: AnySupabaseClient,
  userId: string,
  from: Date,
  until: Date,
  zone: string
): Promise<FeedEvent[] | null> {
  const rows = await entryRowsTouching(admin, userId, from, until);
  return rows && rows.map(row => entryEvent(row, zone));
}

/** Its page is its identity: the same booking keeps one UID across reads. Pure. */
export function commitmentEvent(c: AgendaItem): FeedEvent {
  return {
    uid: (c.href ?? `${c.source}-${c.start}`).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-/, ''),
    title: c.title,
    start: c.start,
    end: c.end ?? null,
    allDay: c.allDay,
    location: c.location ?? null,
    notes: c.href ? new URL(c.href, SITE_URL).toString() : null,
    // No edit time is read for these; a fixed stamp keeps the file the
    // same from one fetch to the next when nothing changed.
    updatedAt: c.start.length === 10 ? `${c.start}T00:00:00.000Z` : c.start,
  };
}

/** Pure. */
function todoEvent(todo: Todo, zone: string): FeedEvent {
  const day = todo.due_day as string;
  return {
    uid: `todo-${todo.id}`,
    title: todo.title,
    start: todo.due_has_time ? (todo.due as string) : day,
    end: null,
    allDay: !todo.due_has_time,
    location: null,
    notes: todo.notes,
    updatedAt: todo.updated_at ?? (todo.due as string),
    // Something to do is not time that is taken.
    free: true,
    ...(todo.repeats ? { repeats: { rule: todo.repeats.rule, zone } } : {}),
  };
}

/**
 * The open to-dos with a day in the span. One somebody asked for is there
 * once it was accepted. One that already is an entry at that minute (a to-do
 * given a time) is left to the entry.
 */
export async function todoEvents(
  admin: AnySupabaseClient,
  userId: string,
  from: Date,
  until: Date,
  opts: { zone: string; now: Date; entries: readonly FeedEvent[] }
): Promise<FeedEvent[] | null> {
  const taken = new Set(opts.entries.map(e => sameSlot(e.title, e.start)));
  const out: FeedEvent[] = [];
  for (let offset = 0; offset < TODOS_MAX; offset += TODOS_PER_PAGE_MAX) {
    const page = await readTodos(admin, userId, {
      zone: opts.zone,
      now: opts.now,
      limit: TODOS_PER_PAGE_MAX,
      offset,
    });
    if (!page) {
      return null;
    }
    for (const todo of page.todos) {
      const at = todo.due ? Date.parse(todo.due) : NaN;
      if (
        at >= from.getTime() &&
        at <= until.getTime() &&
        (!todo.asked_by || todo.asked_by.accepted) &&
        !taken.has(sameSlot(todo.title, todo.due))
      ) {
        out.push(todoEvent(todo, opts.zone));
      }
    }
    // The undated come last, so a page that ends with one is the last with days.
    if (page.more === 0 || !page.todos[page.todos.length - 1]?.due) {
      break;
    }
  }
  return out;
}
