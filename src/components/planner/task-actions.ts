/**
 * Adding a to-do, answering somebody who asked for one, and the addresses
 * that lead from one part of the planner to another. Changing one that is on
 * the list is in todo/todo-calls.ts.
 */

import type { Attachment } from '@bitbaum/chatkit';
import { API_ROUTES } from '@/config/api-routes';
import { CAT_QUERY_PARAM } from '@/config/cat-door';
import { ROUTES } from '@/config/routes';
import { browserTimeZone } from '@/utils/timezone';

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const ok = (call: Promise<Response>) =>
  call.then(
    res => res.ok,
    () => false
  );

/** Answer somebody who asked for it. */
export const taskAnswer = (taskId: string, answer: 'accept' | 'decline') =>
  ok(fetch(API_ROUTES.PLANNER_TASKS.ANSWER(taskId), { method: 'POST', ...json({ answer }) }));

/** Fired when a to-do was added, so a list that is open reads itself again. */
export const TODO_ADDED_EVENT = 'orangecat:todo-added';

/**
 * Add a task; `attachments` are what chatkit's paperclip staged, in its wire
 * shape. Resolves to the new task's id (so it can be handed to a bot at
 * once), or null when it was not added.
 */
export async function taskAdd(
  title: string,
  day: string | null,
  attachments: Attachment[] = [],
  /** What else the line said: a time, and how often. */
  said: { time?: string | null; repeats?: string } = {}
): Promise<string | null> {
  const res = await fetch(API_ROUTES.PLANNER_TASKS.BASE, {
    method: 'POST',
    ...json({
      title,
      // A time without a day is the next such time, which the server knows.
      ...(said.time ? { due: [day, said.time].filter(Boolean).join('T') } : { day }),
      ...(said.repeats ? { repeats: said.repeats } : {}),
      zone: browserTimeZone(),
      ...(attachments.length ? { attachments } : {}),
    }),
  }).catch(() => null);
  if (!res?.ok) {
    return null;
  }
  window.dispatchEvent(new Event(TODO_ADDED_EVENT));
  const body = (await res.json().catch(() => null)) as { data?: { id?: unknown } } | null;
  return typeof body?.data?.id === 'string' ? body.data.id : null;
}

/** `?open=<id>` on the to-do list opens that to-do; `?add=1` starts a new one. */
export const OPEN_PARAM = 'open';
export const ADD_PARAM = 'add';

/** The to-do list with this one open. Pure. */
export const todoHref = (id: string) =>
  `${ROUTES.DASHBOARD.TASKS}?${OPEN_PARAM}=${encodeURIComponent(id)}`;

/** The words the calendar opens its add sheet with: `?plan=<title>&day=<day>`. */
export const PLAN_PARAM = 'plan';
export const DAY_PARAM = 'day';

/** The calendar, opened to give this task a time on that day. Pure. */
export function planHref(title: string, day: string | null): string {
  const q = new URLSearchParams({ [PLAN_PARAM]: title });
  if (day) {
    q.set(DAY_PARAM, day);
  }
  return `${ROUTES.DASHBOARD.CALENDAR}?${q.toString()}`;
}

/** What the Cat is sent for a to-do: its words and its address. Pure. */
export function catAskForTask(
  task: { id: string; title: string; notes?: string | null },
  origin: string
): string {
  return [
    `Here is a task from my to-do list: "${task.title}".`,
    task.notes?.trim() ? `Notes: ${task.notes.trim()}` : null,
    `${origin}${ROUTES.DASHBOARD.TASKS_VIEW(task.id)}`,
    'Help me get it done, and offer to remind me.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** The Cat, asked this in the person's own words; it is sent as if typed. Pure. */
export function askCatHref(words: string): string {
  return `${ROUTES.DASHBOARD.CAT}?${CAT_QUERY_PARAM}=${encodeURIComponent(words)}`;
}
