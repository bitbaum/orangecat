/**
 * /api/planner/tasks/[id]/when — when one of your to-dos fits.
 *   GET ?zone=…            → { suggestions: [{ start, label }] }, free in your calendar before its deadline
 *   POST { start, zone, minutes? } → it goes in your calendar at that time, and its due time moves there
 * The logic is services/planner/when-to-do.ts.
 */
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiBadRequest, apiNotFound, apiRateLimited, apiSuccess } from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { scheduleTask, timesForOwnTask } from '@/services/planner/when-to-do';
import { FALLBACK_ZONE, plannerZone } from '@/services/planner/zone';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const scheduleSchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  zone: z.string().optional().nullable(),
  minutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .optional(),
});

async function zoneFor(request: AuthenticatedRequest, offered: string | null | undefined) {
  return (await plannerZone(request.supabase, request.user.id, offered)) ?? FALLBACK_ZONE;
}

export const GET = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { id } = await context.params;
  const invalid = getValidationError(validateUUID(id, 'task ID'));
  if (invalid) {
    return invalid;
  }
  const offered = new URL((request as NextRequest).url).searchParams.get('zone');
  const suggestions = await timesForOwnTask(
    request.supabase,
    request.user.id,
    id,
    await zoneFor(request, offered)
  );
  return suggestions ? apiSuccess({ suggestions }) : apiNotFound('Task not found');
});

export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { id } = await context.params;
  const invalid = getValidationError(validateUUID(id, 'task ID'));
  if (invalid) {
    return invalid;
  }
  const rl = await rateLimitWriteAsync(request.user.id);
  if (!rl.success) {
    return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
  }
  const parsed = scheduleSchema.safeParse(await (request as NextRequest).json().catch(() => null));
  if (!parsed.success) {
    return apiBadRequest('A start time such as 2026-11-16T09:00 is needed.');
  }
  const done = await scheduleTask(request.supabase, request.user.id, {
    taskId: id,
    start: parsed.data.start,
    zone: await zoneFor(request, parsed.data.zone),
    minutes: parsed.data.minutes,
  });
  if (!done.ok) {
    return done.notFound ? apiNotFound('Task not found') : apiBadRequest(done.error);
  }
  return apiSuccess({ id, start: parsed.data.start, entryId: done.entryId });
});
