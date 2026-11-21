/**
 * `routine_add`, `routine_list` and `routine_remove`: what the Cat does on
 * its own each day at the person's time. Bodies: services/cat/routines.ts.
 */
import { addCatRoutine, readCatRoutines, removeCatRoutine } from '@/services/cat/routines';
import type { ActionHandler } from './types';

export const routineHandlers: Record<string, ActionHandler> = {
  routine_add: (supabase, userId, _actorId, params) => addCatRoutine(supabase, userId, params),
  routine_list: (supabase, userId) => readCatRoutines(supabase, userId),
  routine_remove: (supabase, userId, _actorId, params) =>
    removeCatRoutine(supabase, userId, params),
};
