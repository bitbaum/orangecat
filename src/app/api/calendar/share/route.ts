/**
 * Your OrangeCat calendar in your phone's calendar.
 *
 * GET    /api/calendar/share — { links, todos }; links is null when it is off
 * POST   /api/calendar/share — turn it on, or make a new link (the old one stops)
 * PATCH  /api/calendar/share { todos } — put to-dos with a day in it, or leave them out
 * DELETE /api/calendar/share — turn it off
 */

import { createPlannerRoute } from '@/lib/api/plannerRoute';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiConflict,
  apiInternalError,
  apiNoContent,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { calendarShareSchema } from '@/lib/schemas/planner';
import { makeShare, readShare, shareTodos, stopShare } from '@/services/planner/share';
import { logger } from '@/utils/logger';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    return apiSuccess(await readShare(request.supabase, request.user.id), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    logger.error('calendar share load failed', error, 'CalendarShareAPI');
    return apiInternalError('Your calendar link could not be loaded');
  }
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  const rl = await rateLimitWriteAsync(request.user.id);
  if (!rl.success) {
    return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
  }
  const links = await makeShare(request.supabase, request.user.id).catch(() => null);
  return links
    ? apiSuccess({ links }, { status: 201 })
    : apiInternalError('Your calendar link could not be made');
});

export const PATCH = createPlannerRoute({
  schema: calendarShareSchema,
  failure: 'Your calendar link could not be changed',
  handler: async ({ supabase, userId, data }) =>
    (await shareTodos(supabase, userId, data.todos))
      ? apiSuccess(await readShare(supabase, userId))
      : apiConflict('Turn the calendar link on first.'),
});

export const DELETE = withAuth(async (request: AuthenticatedRequest) => {
  const rl = await rateLimitWriteAsync(request.user.id);
  if (!rl.success) {
    return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
  }
  await stopShare(request.supabase, request.user.id);
  return apiNoContent();
});
