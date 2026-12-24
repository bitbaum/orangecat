/**
 * A person's own planner, as functions of the person and the parameters:
 * their to-do list and their calendar. One body per hand.
 *
 * Two callers run them, as with the Loki hands and the connector reads: the
 * Cat's handlers, and a bot's work loop when its owner switched that hand to
 * "on its own". Nothing here leaves OrangeCat or is seen by anyone else: a
 * task or a calendar entry is private to its owner, which is why a bot may
 * be trusted to add one without a tap where publishing something may not.
 */

import { handZone } from './zone';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { addCalendarEntry, agendaText, readAgenda, removeCalendarEntry } from './calendar';
import { moveCalendarEntry } from './calendar-move';
import { freeTimeText } from './free-time';
import {
  completeTask,
  createTask,
  readOpenTasksText,
  updateTask,
  type PlannerOutcome,
} from './tasks';

export type PlannerHand = (
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  /** Who is writing: 'cat', or a bot's id. Kept on a calendar entry. */
  madeBy?: string,
  /** The zone the person's browser sent with this turn, for one who saved none. */
  turnZone?: string | null
) => Promise<PlannerOutcome>;

/** A read run in code before the model carries the turn's zone in its parameters (pre-read.ts). */
const offeredZone = (params: Record<string, unknown>, turnZone?: string | null) =>
  turnZone ?? (typeof params.zone === 'string' ? params.zone : null);

const said = (text: string): PlannerOutcome => ({
  success: true,
  data: { text, displayMessage: text },
});

export const PLANNER_HANDS: Readonly<Record<string, PlannerHand>> = {
  /** What is open on the to-do list, a page at a time. Read-only. */
  tasks_read: async (supabase, userId, params, _madeBy, turnZone) => {
    const zone = await handZone(supabase, userId, offeredZone(params, turnZone));
    const text = await readOpenTasksText(supabase, userId, zone, params.page);
    return text
      ? said(text)
      : { success: false, error: 'Your to-do list could not be read just now.' };
  },
  create_task: async (supabase, userId, params, madeBy, turnZone) =>
    createTask(supabase, userId, params, {
      madeBy: madeBy ?? 'cat',
      zone: await handZone(supabase, userId, turnZone),
    }),
  complete_task: async (supabase, userId, params, _madeBy, turnZone) =>
    completeTask(supabase, userId, params, { zone: await handZone(supabase, userId, turnZone) }),
  update_task: async (supabase, userId, params, madeBy, turnZone) =>
    updateTask(supabase, userId, params, {
      madeBy: madeBy ?? 'cat',
      zone: await handZone(supabase, userId, turnZone),
    }),

  /** The coming days: own entries, what falls due, and a connected Google calendar. Read-only. */
  calendar_read: async (supabase, userId, params, _madeBy, turnZone) => {
    // Their own zone, else the one their browser sent with the message: a
    // person who never set one read their day in UTC, an hour early in
    // Zurich (dogfooded 2026-11-15).
    const zone = await handZone(supabase, userId, offeredZone(params, turnZone));
    const agenda = await readAgenda(supabase, userId, params.days, new Date(), { zone });
    // With what is taken comes what is open, worked out in code: a model
    // asked "when am I free tomorrow?" otherwise subtracts times in its head.
    return said(
      [agendaText(agenda, zone), freeTimeText(agenda, zone)].filter(Boolean).join('\n\n')
    );
  },
  calendar_add: async (supabase, userId, params, madeBy, turnZone) =>
    addCalendarEntry(supabase, userId, params, {
      madeBy: madeBy ?? 'cat',
      zone: await handZone(supabase, userId, turnZone),
    }),
  /** Only an own entry moves; one from a linked calendar, Google, a booking or an event says where. */
  calendar_move: async (supabase, userId, params, madeBy, turnZone) =>
    moveCalendarEntry(supabase, userId, params, {
      madeBy: madeBy ?? 'cat',
      zone: await handZone(supabase, userId, turnZone),
    }),
  calendar_remove: async (supabase, userId, params, _madeBy, turnZone) =>
    removeCalendarEntry(supabase, userId, params, {
      zone: await handZone(supabase, userId, turnZone),
    }),
};

export function isPlannerHand(actionId: string): boolean {
  return Object.prototype.hasOwnProperty.call(PLANNER_HANDS, actionId);
}
