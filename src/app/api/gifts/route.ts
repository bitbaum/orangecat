/** POST /api/gifts — offer something: {what, details?, place?}. The lists are read by the page. */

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
import { giftSchema } from '@/config/gifts';
import { offerGift } from '@/domain/gifts/service';

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(limit));
    }
    const gift = giftSchema.safeParse(await request.json().catch(() => null));
    if (!gift.success) {
      return apiBadRequest('Say in a few words what you give.');
    }
    const result = await offerGift(createAdminClient(), request.user.id, gift.data);
    return result.ok ? apiCreated(result.data) : apiConflict(result.message);
  } catch (error) {
    return handleApiError(error);
  }
});
