/**
 * /api/planner/tasks/[id]/done
 *   POST { due_day?, notes? } → ticks it off; one that repeats moves to its next date
 *   DELETE ?completion=…      → takes the tick back
 * Ticking off what is already done is not an error: `already` says so.
 */
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { apiSuccess } from '@/lib/api/standardResponse';
import { todoTickSchema, todoZoneSchema } from '@/lib/schemas/planner';
import type { TickDetails } from '@/services/planner/todo-done';
import { changeTodo, type TodoWriteOptions } from '@/services/planner/todo-write';
import type { AnySupabaseClient } from '@/lib/supabase/types';

const UUID = /^[0-9a-f-]{36}$/i;

async function setDone(
  supabase: AnySupabaseClient,
  userId: string,
  id: string,
  done: boolean,
  opts: TodoWriteOptions & { tick: TickDetails }
) {
  const result = await changeTodo(supabase, userId, id, { done }, opts);
  return result.ok
    ? apiSuccess({
        id,
        todo: result.todo,
        undo: result.undo,
        already: result.already,
        completion_id: result.completionId,
      })
    : plannerRefused(result);
}

export const POST = createPlannerRoute({
  schema: todoTickSchema,
  failure: 'That could not be ticked off',
  handler: ({ supabase, userId, id, zone, data }) =>
    setDone(supabase, userId, id, true, {
      zone,
      tick: { dueDay: data.due_day, notes: data.notes },
    }),
});

export const DELETE = createPlannerRoute({
  schema: todoZoneSchema,
  failure: 'That could not be opened again',
  handler: ({ supabase, userId, id, zone, search }) => {
    const completion = search.get('completion');
    return setDone(supabase, userId, id, false, {
      zone,
      tick: { completionId: completion && UUID.test(completion) ? completion : null },
    });
  },
});
