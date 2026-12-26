/** POST /api/matching — promise a sum on top of what others give: {amount, currency, closes_at, projects} */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiConflict,
  apiCreated,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { matchingSchema } from '@/config/matching';
import { promiseMatching } from '@/domain/matching/service';

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(limit));
    }
    const input = matchingSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return apiBadRequest('Enter a sum, a day and the projects.');
    }
    const result = await promiseMatching(createAdminClient(), request.user.id, input.data);
    if (result.ok) {
      return apiCreated(result.data);
    }
    return result.status === 409 ? apiConflict(result.message) : apiBadRequest(result.message);
  } catch (error) {
    return handleApiError(error);
  }
});
