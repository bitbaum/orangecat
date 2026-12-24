/**
 * What a page can do to a task of the person's own, in one place: the to-do
 * list and the calendar tick off, move and add through the same three calls,
 * so a task behaves the same wherever it is met.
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

export const taskDone = (taskId: string) =>
  ok(fetch(API_ROUTES.PLANNER_TASKS.DONE(taskId), { method: 'POST' }));

/** Answer somebody who asked for it. */
export const taskAnswer = (taskId: string, answer: 'accept' | 'decline') =>
  ok(fetch(API_ROUTES.PLANNER_TASKS.ANSWER(taskId), { method: 'POST', ...json({ answer }) }));

export const taskMove = (taskId: string, day: string | null) =>
  ok(
    fetch(API_ROUTES.PLANNER_TASKS.BY_ID(taskId), {
      method: 'PATCH',
      ...json({ day, zone: browserTimeZone() }),
    })
  );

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
  const body = (await res.json().catch(() => null)) as { data?: { id?: unknown } } | null;
  return typeof body?.data?.id === 'string' ? body.data.id : null;
}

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

/** The Cat, asked this in the person's own words; it is sent as if typed. Pure. */
export function askCatHref(words: string): string {
  return `${ROUTES.DASHBOARD.CAT}?${CAT_QUERY_PARAM}=${encodeURIComponent(words)}`;
}
