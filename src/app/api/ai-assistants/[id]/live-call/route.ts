/**
 * POST /api/ai-assistants/[id]/live-call  { language? } → a ticket for one call
 *
 * A person pressed Talk on their own bot. The ticket opens one live call at
 * the provider their own key is from, and is useless two minutes later; the
 * key itself is never in the answer (services/voice/live-call.ts).
 *
 * No call to give is 409 with the reason as `details.reason`, so the screen
 * says which it is: no key saved, a key the provider does not take, an
 * account with nothing left on it.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiError,
  apiInternalError,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { applyRateLimitHeaders, rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { openLiveCall } from '@/services/voice/live-call';
import { logger } from '@/utils/logger';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const Body = z.object({
  /** The language the person's browser is in: "de", "de-CH". The provider guesses without it. */
  language: z
    .string()
    .regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
    .max(20)
    .optional(),
});

export const POST = withAuth(async (request: AuthenticatedRequest, context: RouteContext) => {
  const { id } = await context.params;
  const invalid = getValidationError(validateUUID(id, 'assistant ID'));
  if (invalid) {
    return invalid;
  }
  try {
    const limit = await rateLimitWriteAsync(request.user.id);
    if (!limit.success) {
      return applyRateLimitHeaders(
        apiRateLimited('Rate limit exceeded', retryAfterSeconds(limit)),
        limit
      );
    }
    const parsed = Body.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return apiBadRequest('Expected { language? }.');
    }
    const call = await openLiveCall(request.supabase, request.user.id, id, {
      language: parsed.data.language,
    });
    if ('refused' in call) {
      if (call.refused === 'not-found') {
        return apiNotFound('Bot not found');
      }
      return apiError('There is no live call to give.', 'LIVE_CALL_REFUSED', 409, {
        reason: call.refused,
        provider: call.offer.providerName,
      });
    }
    return applyRateLimitHeaders(
      apiSuccess(
        { ticket: call.ticket, offer: call.offer },
        { headers: { 'Cache-Control': 'private, no-store' } }
      ),
      limit
    );
  } catch (error) {
    logger.error('live call could not be opened', error, 'LiveCall');
    return apiInternalError();
  }
});
