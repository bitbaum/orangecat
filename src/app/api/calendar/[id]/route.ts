/**
 * /api/calendar/[id] — one of your own calendar entries.
 *   GET    → { entry }
 *   PATCH  { title?, start?, end?, minutes?, all_day?, where?, notes?, repeats?, zone? }
 *   DELETE → takes it out
 * A write answers { entry, undo }. After PATCH, `undo.arguments` is the PATCH that takes it
 * back; after DELETE it is the POST to /api/calendar that puts the whole entry back.
 * One that repeats is one entry: a change or a removal is for all of its days.
 * The rules are services/planner/entry-write.ts.
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createPlannerRoute, plannerRefused } from '@/lib/api/plannerRoute';
import { apiNotFound, apiSuccess } from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { entryPatchSchema, todoZoneSchema } from '@/lib/schemas/planner';
import { readEntry } from '@/services/planner/entry-read';
import {
  changeEntry,
  NO_SUCH_ENTRY,
  removeEntry,
  type EntryResult,
} from '@/services/planner/entry-write';
import { handZone } from '@/services/planner/zone';

const answer = (result: EntryResult) =>
  result.ok ? apiSuccess({ entry: result.entry, undo: result.undo }) : plannerRefused(result);

export const GET = withAuth(
  async (request: AuthenticatedRequest, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    const invalid = getValidationError(validateUUID(id, 'ID'));
    if (invalid) {
      return invalid;
    }
    const { supabase, user } = request;
    const offered = new URL(request.url).searchParams.get('zone');
    const zone = await handZone(supabase, user.id, offered);
    const entry = await readEntry(supabase, user.id, id, zone);
    return entry
      ? apiSuccess({ entry }, { headers: { 'Cache-Control': 'private, no-store' } })
      : apiNotFound(NO_SUCH_ENTRY);
  }
);

export const PATCH = createPlannerRoute({
  schema: entryPatchSchema,
  failure: 'That could not be changed',
  handler: async ({ supabase, userId, id, zone, data: { zone: _zone, location, ...fields } }) =>
    answer(
      await changeEntry(
        supabase,
        userId,
        id,
        { ...fields, where: fields.where === undefined ? location : fields.where },
        { zone }
      )
    ),
});

export const DELETE = createPlannerRoute({
  schema: todoZoneSchema,
  failure: 'That could not be removed',
  handler: async ({ supabase, userId, id, zone }) =>
    answer(await removeEntry(supabase, userId, id, { zone })),
});
