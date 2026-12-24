/**
 * /api/planner/tasks/[id] — one to-do of yours, or one you were asked to do.
 *   GET    → { todo }
 *   PATCH  { title?, notes?, day? | due?, priority?, reminder?, repeats?, done?, removed?, zone? }
 *   DELETE → takes it off the list; { removed: false } puts it back
 * A write answers { id, todo, undo }: `undo.arguments` is the PATCH that takes it back.
 * The rules are services/planner/todo-write.ts.
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { apiNotFound, apiServiceUnavailable, apiSuccess } from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { todoPatchSchema, todoZoneSchema } from '@/lib/schemas/planner';
import { findTodo } from '@/services/planner/todo-read';
import { todoOf } from '@/services/planner/todo-shape';
import {
  changeTodo,
  NO_SUCH_TODO,
  removeTodo,
  type TodoResult,
} from '@/services/planner/todo-write';
import { handZone } from '@/services/planner/zone';

const answer = (result: TodoResult) =>
  result.ok
    ? apiSuccess({ id: result.todo.id, todo: result.todo, undo: result.undo })
    : plannerRefused(result);

export const GET = withAuth(
  async (request: AuthenticatedRequest, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    const invalid = getValidationError(validateUUID(id, 'ID'));
    if (invalid) {
      return invalid;
    }
    const { supabase, user } = request;
    const offered = new URL(request.url).searchParams.get('zone');
    const found = await findTodo(supabase, user.id, id);
    if (found === 'failed') {
      return apiServiceUnavailable('This to-do could not be loaded just now. Try again.');
    }
    if (!found) {
      return apiNotFound(NO_SUCH_TODO);
    }
    const zone = await handZone(supabase, user.id, offered);
    const todo = todoOf(found.row, {
      viewer: user.id,
      zone,
      now: new Date(),
      askedBy: found.askedBy,
    });
    return apiSuccess({ todo }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
);

export const PATCH = createPlannerRoute({
  schema: todoPatchSchema,
  failure: 'That could not be changed',
  handler: async ({ supabase, userId, id, zone, data: { zone: _zone, day, due, ...change } }) =>
    answer(
      await changeTodo(
        supabase,
        userId,
        id,
        { ...change, due: due === undefined ? day : due },
        {
          zone,
        }
      )
    ),
});

export const DELETE = createPlannerRoute({
  schema: todoZoneSchema,
  failure: 'That could not be deleted',
  handler: async ({ supabase, userId, id, zone }) =>
    answer(await removeTodo(supabase, userId, id, { zone })),
});
