/**
 * Task Completion API
 *
 * POST /api/tasks/[id]/complete - Tick a task off, with notes and how long it took
 *
 * The person who made it and a person they asked can. The rules, the next date
 * of one that repeats and the notice to whoever made it are
 * services/planner/todo-done.ts. Ticking off what is done already is not an error.
 */

import { apiSuccess } from '@/lib/api/standardResponse';
import { plannerRefused } from '@/lib/api/plannerRoute';
import { createTaskActionRoute } from '@/lib/api/taskActionRoute';
import { taskCompletionSchema } from '@/lib/schemas/tasks';
import { changeTodo } from '@/services/planner/todo-write';
import { handZone } from '@/services/planner/zone';

export const POST = createTaskActionRoute({
  schema: taskCompletionSchema,
  routeName: 'POST /api/tasks/[id]/complete',
  handler: async ({ taskId, user, supabase, data }) => {
    const done = await changeTodo(
      supabase,
      user.id,
      taskId,
      { done: true },
      {
        zone: await handZone(supabase, user.id),
        tick: { notes: data.notes, minutes: data.duration_minutes },
      }
    );
    return done.ok
      ? apiSuccess(
          { completion: { id: done.completionId }, todo: done.todo, already: done.already },
          { status: done.already ? 200 : 201 }
        )
      : plannerRefused(done);
  },
});
