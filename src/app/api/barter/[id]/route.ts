/**
 * /api/barter/[id] — one barter.
 *
 * GET   the terms, the other party and the schedule, for a party only.
 * PATCH answer it while proposed: accept or decline (the person asked),
 *       withdraw (the proposer). The domain checks which side the caller is.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiBadRequest,
  apiNotFound,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { barterRespondSchema } from '@/config/barter';
import { getBarter, respondToBarter } from '@/domain/barter/barterService';

type Context = { params: Promise<{ id: string }> };

export const GET = withAuth(async (request: AuthenticatedRequest, context: Context) => {
  try {
    const { id } = await context.params;
    const barter = await getBarter(request.supabase, request.user.id, id);
    return barter ? apiSuccess({ barter }) : apiNotFound('That barter was not found.');
  } catch (error) {
    return handleApiError(error);
  }
});

export const PATCH = withAuth(async (request: AuthenticatedRequest, context: Context) => {
  try {
    const { user, supabase } = request;
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited('Too many updates. Please slow down.', retryAfterSeconds(rl));
    }
    const { id } = await context.params;
    const parsed = barterRespondSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Invalid request', parsed.error.flatten());
    }
    const result = await respondToBarter(supabase, user.id, id, parsed.data.action);
    if (!result.ok) {
      return apiBadRequest(result.message, { reason: result.reason });
    }
    return apiSuccess({ id, status: result.status });
  } catch (error) {
    return handleApiError(error);
  }
});
