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

import { FALLBACK_ZONE, plannerZone } from './zone';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getBotSettings } from '@/services/companions/rules';
import { addCalendarEntry, agendaText, readAgenda, removeCalendarEntry } from './calendar';
import { moveCalendarEntry } from './calendar-move';
import { freeTimeText } from './free-time';
import {
  completeTask,
  createTask,
  openTasksText,
  readOpenTasks,
  updateTask,
  type PlannerOutcome,
} from './tasks';

export type PlannerHand = (
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>,
  /** Who is writing: 'cat', or a bot's id. Kept on a calendar entry. */
  madeBy?: string
) => Promise<PlannerOutcome>;

/** The person's own time zone, when they set one (Settings → bot rules). */
async function zoneOf(supabase: AnySupabaseClient, userId: string): Promise<string | null> {
  // A person who never set one is not in UTC: a time the model writes with no
  // offset was stored as UTC and showed an hour late in Zurich (dogfooded 2026-12-03).
  return (await getBotSettings(supabase, userId).catch(() => null))?.timeZone ?? FALLBACK_ZONE;
}

const said = (text: string): PlannerOutcome => ({
  success: true,
  data: { text, displayMessage: text },
});

export const PLANNER_HANDS: Readonly<Record<string, PlannerHand>> = {
  /** What is open on the to-do list. Read-only. */
  tasks_read: async (supabase, userId) => {
    const tasks = await readOpenTasks(supabase, userId);
    return tasks
      ? said(openTasksText(tasks))
      : { success: false, error: 'Your to-do list could not be read just now.' };
  },
  create_task: (supabase, userId, params) => createTask(supabase, userId, params),
  complete_task: (supabase, userId, params) => completeTask(supabase, userId, params),
  update_task: (supabase, userId, params) => updateTask(supabase, userId, params),

  /** The coming days: own entries, what falls due, and a connected Google calendar. Read-only. */
  calendar_read: async (supabase, userId, params) => {
    // Their own zone, else the one their browser sent with the message: a
    // person who never set one read their day in UTC, an hour early in
    // Zurich (dogfooded 2026-11-15).
    const offered = typeof params.zone === 'string' ? params.zone : null;
    const [agenda, zone] = await Promise.all([
      readAgenda(supabase, userId, params.days),
      plannerZone(supabase, userId, offered).catch(() => null),
    ]);
    // With what is taken comes what is open, worked out in code: a model
    // asked "when am I free tomorrow?" otherwise subtracts times in its head.
    return said(
      [agendaText(agenda, zone), freeTimeText(agenda, zone)].filter(Boolean).join('\n\n')
    );
  },
  calendar_add: async (supabase, userId, params, madeBy) =>
    addCalendarEntry(supabase, userId, params, {
      madeBy: madeBy ?? 'cat',
      zone: await zoneOf(supabase, userId),
    }),
  /** Only an own entry moves; one from a linked calendar, Google, a booking or an event says where. */
  calendar_move: async (supabase, userId, params) =>
    moveCalendarEntry(supabase, userId, params, { zone: await zoneOf(supabase, userId) }),
  calendar_remove: (supabase, userId, params) => removeCalendarEntry(supabase, userId, params),
};

export function isPlannerHand(actionId: string): boolean {
  return Object.prototype.hasOwnProperty.call(PLANNER_HANDS, actionId);
}
