/**
 * /api/barter — trades with no money in between.
 *
 * GET  every barter the caller is a party to.
 * POST propose one to another person; the caller is always party A, taken
 *      from the session, never from the body.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiBadRequest,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createBarterSchema } from '@/config/barter';
import { createBarter, listBarters } from '@/domain/barter/barterService';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const { user, supabase } = request;
    return apiSuccess({ barters: await listBarters(supabase, user.id) });
  } catch (error) {
    return handleApiError(error);
  }
});

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const { user, supabase } = request;
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = createBarterSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Check the terms', parsed.error.flatten());
    }
    const result = await createBarter(supabase, user.id, parsed.data);
    if (!result.ok) {
      return apiBadRequest(result.message, { reason: result.reason });
    }
    return apiSuccess({ id: result.id }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
});
