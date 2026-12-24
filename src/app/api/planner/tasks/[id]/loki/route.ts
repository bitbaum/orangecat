/**
 * /api/planner/tasks/[id]/loki — send one of your own to-dos to Loki.
 *   GET  → { linked, projects: [{ id, name }], more }: the projects to choose from
 *   POST { project, again? } → { todo, certain }: sent; `todo.loki` says how it stands
 * `again` sends it although an earlier run has not ended.
 * The rules are services/planner/todo-loki.ts.
 */
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { apiServiceUnavailable, apiSuccess } from '@/lib/api/standardResponse';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { todoLokiSchema } from '@/lib/schemas/planner';
import { getUserActorId } from '@/domain/actors';
import { fetchLokiActorStatus, LOKI_PROJECTS_READ_MAX } from '@/services/loki/actor-status';
import { sendTodoToLoki } from '@/services/planner/todo-loki';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  const actorId = await getUserActorId(request.supabase, request.user.id);
  // Read now, not the Cat's copy: a person who has just linked it is here to see that.
  const status = actorId
    ? await fetchLokiActorStatus(actorId, { fresh: true })
    : { linked: false, projects: [] };
  if (!status) {
    return apiServiceUnavailable('Your projects in Loki could not be read just now. Try again.');
  }
  return apiSuccess(
    {
      linked: status.linked,
      projects: status.projects.map(p => ({ id: p.id, name: p.name })),
      more: status.projects.length >= LOKI_PROJECTS_READ_MAX,
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
});

export const POST = createPlannerRoute({
  schema: todoLokiSchema,
  failure: 'That could not be sent to Loki',
  handler: async ({ supabase, userId, id, zone, data }) => {
    const sent = await sendTodoToLoki(supabase, userId, id, data.project, {
      zone,
      again: data.again,
    });
    return sent.ok ? apiSuccess({ todo: sent.todo, certain: sent.certain }) : plannerRefused(sent);
  },
});
