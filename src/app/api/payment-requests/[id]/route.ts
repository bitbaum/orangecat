/**
 * PATCH /api/payment-requests/[id] — answer an open request.
 *
 * { status }: the asker cancels, the person asked declines. RLS enforces which
 * of those the caller may do.
 * { action }: for a payment made where we cannot look (Twint, PayPal, a bank).
 * The person asked claims it; only the asker, who would lose by a wrong yes,
 * says it arrived, and that is what marks the request paid.
 */

import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiSuccess,
  apiBadRequest,
  apiInternalError,
  apiRateLimited,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { closePaymentRequest } from '@/domain/payments/paymentRequestService';
import { answerRequestClaim, claimRequestPaid } from '@/domain/payments/requestAnswers';
import { PAYMENT_METHOD_IDS } from '@/config/payment-methods';
import { logger } from '@/utils/logger';

const patchSchema = z.union([
  z.object({ status: z.enum(['cancelled', 'declined']) }),
  z.object({ action: z.literal('claim'), method: z.enum(PAYMENT_METHOD_IDS) }),
  z.object({ action: z.enum(['arrived', 'not_arrived']) }),
]);
type Answer = z.infer<typeof patchSchema>;

function answer(
  supabase: AuthenticatedRequest['supabase'],
  userId: string,
  id: string,
  body: Answer
) {
  if ('status' in body) {
    return closePaymentRequest(supabase, userId, id, body.status);
  }
  return body.action === 'claim'
    ? claimRequestPaid(userId, id, body.method)
    : answerRequestClaim(userId, id, body.action === 'arrived');
}

export const PATCH = withAuth(
  async (request: AuthenticatedRequest, context: { params: Promise<{ id: string }> }) => {
    try {
      const { user, supabase } = request;

      const rl = await rateLimitWriteAsync(user.id);
      if (!rl.success) {
        return apiRateLimited('Too many updates. Please slow down.', retryAfterSeconds(rl));
      }

      const { id } = await context.params;
      const idError = getValidationError(validateUUID(id, 'request ID'));
      if (idError) {
        return idError;
      }

      const parsed = patchSchema.safeParse(await request.json().catch(() => ({})));
      if (!parsed.success) {
        return apiBadRequest('Invalid request', parsed.error.flatten());
      }

      const result = await answer(supabase, user.id, id, parsed.data);
      if (!result.ok) {
        return apiBadRequest(result.message, { reason: result.reason });
      }
      return apiSuccess({ id, ...parsed.data });
    } catch (error) {
      logger.error('close payment request failed', { error }, 'PaymentRequest');
      return apiInternalError('Could not update that request.');
    }
  }
);
