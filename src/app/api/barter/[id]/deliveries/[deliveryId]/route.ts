/**
 * PATCH /api/barter/[id]/deliveries/[deliveryId] — one step on one delivery.
 *
 * The giver marks it delivered; only the receiver confirms it. Neither may
 * take the other's step: the domain checks which side the caller holds.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiBadRequest,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { deliveryActionSchema } from '@/config/barter';
import { actOnDelivery } from '@/domain/barter/barterService';

type Context = { params: Promise<{ id: string; deliveryId: string }> };

export const PATCH = withAuth(async (request: AuthenticatedRequest, context: Context) => {
  try {
    const { user, supabase } = request;
    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited('Too many updates. Please slow down.', retryAfterSeconds(rl));
    }
    const { id, deliveryId } = await context.params;
    const parsed = deliveryActionSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Invalid request', parsed.error.flatten());
    }
    const result = await actOnDelivery(supabase, user.id, id, deliveryId, parsed.data.action);
    if (!result.ok) {
      return apiBadRequest(result.message, { reason: result.reason });
    }
    return apiSuccess({ id: deliveryId, status: result.status });
  } catch (error) {
    return handleApiError(error);
  }
});
