/**
 * The shape of "get ready" suggestions, and the link that carries them:
 * browser-safe, with no model call in it (that is prepare.ts, on the
 * server). The Cat's morning message names an entry coming up; its link
 * opens the to-do list on that entry, where one tap asks for the to-dos.
 * The morning job never asks the model itself: the platform's free keys
 * are spent only when a person asks (no-background-ai.test.ts). A link may
 * also carry to-dos already made, which are then offered as they are.
 */

export const PREP_MAX = 4;
export const PREP_TITLE_MAX = 120;

export interface PrepEntry {
  title: string;
  /** YYYY-MM-DD the entry falls on. */
  day: string;
  /** "09:00", "09:00 to 10:00", "All day". */
  time?: string | null;
  location?: string | null;
}

export interface PrepTodo {
  title: string;
  /** YYYY-MM-DD it is due: never before today, never after the entry's day. */
  day: string;
}

export interface GetReady {
  entry: PrepEntry;
  /** Empty: the person asks for them with a tap. */
  todos: PrepTodo[];
}

/** The query parameter the to-do list reads a suggestion from. */
export const READY_PARAM = 'ready';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const clip = (s: unknown, max: number) =>
  typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** The suggestion as the value of `?ready=`. Pure. */
export function readyParam(ready: GetReady): string {
  return JSON.stringify({
    e: { t: ready.entry.title, d: ready.entry.day },
    t: ready.todos.slice(0, PREP_MAX).map(t => [t.title, t.day]),
  });
}

/** A suggestion read back from `?ready=`; null when it is not one. Pure. */
export function readReady(param: string | null | undefined): GetReady | null {
  if (!param) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(param);
  } catch {
    return null;
  }
  const r = raw as { e?: { t?: unknown; d?: unknown }; t?: unknown };
  const title = clip(r?.e?.t, 200);
  const day = typeof r?.e?.d === 'string' && DAY.test(r.e.d) ? r.e.d : null;
  if (!title || !day) {
    return null;
  }
  const todos = (Array.isArray(r.t) ? r.t : [])
    .slice(0, PREP_MAX)
    .flatMap((pair: unknown): PrepTodo[] => {
      if (!Array.isArray(pair)) {
        return [];
      }
      const t = clip(pair[0], PREP_TITLE_MAX);
      const d = typeof pair[1] === 'string' && DAY.test(pair[1]) ? pair[1] : null;
      return t && d ? [{ title: t, day: d }] : [];
    });
  return { entry: { title, day }, todos };
}
