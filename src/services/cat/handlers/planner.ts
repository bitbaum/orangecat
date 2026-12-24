/**
 * `tasks_read`, `calendar_read`, `calendar_add`, `calendar_remove` and
 * `calendar_move`: the person's own to-do list and calendar.
 *
 * The bodies are services/planner/hands.ts, shared with a bot's own work
 * loop. (create_task, complete_task and update_task are the planner's too;
 * they stay registered in productivity.ts beside set_reminder.)
 */
import { PLANNER_HANDS } from '@/services/planner/hands';
import type { ActionHandler } from './types';

const viaPlanner =
  (id: string): ActionHandler =>
  (supabase, userId, _actorId, params, turn) =>
    PLANNER_HANDS[id](supabase, userId, params, 'cat', turn?.zone);

export const plannerHandlers: Record<string, ActionHandler> = {
  tasks_read: viaPlanner('tasks_read'),
  calendar_read: viaPlanner('calendar_read'),
  calendar_add: viaPlanner('calendar_add'),
  calendar_move: viaPlanner('calendar_move'),
  calendar_remove: viaPlanner('calendar_remove'),
};
