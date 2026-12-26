/**
 * POST /api/payments/direct: "I've paid", in an app OrangeCat cannot see into.
 *
 * Records a payment to a person or for a listing as reported, and tells the
 * recipient, whose "It arrived" is what settles it. No account is needed; with
 * one, the payment is the payer's own. The answer carries a status token, polled
 * like any account-free payment (/api/v1/payments/public/[intent]).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  apiBadRequest,
  apiError,
  apiInternalError,
  apiRateLimited,
  apiSuccess,
} from '@/lib/api/standardResponse';
import { DirectPaymentError, reportDirectPayment } from '@/domain/payments/directPayments';
import { clientIpKey } from '@/lib/client-ip';
import { rateLimitPaymentClaim, rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createServerClient } from '@/lib/supabase/server';
import { directPaymentSchema } from '@/lib/validation/finance';
import { logger } from '@/utils/logger';

export async function POST(request: Request) {
  const limit = await rateLimitWriteAsync(`direct-payment:${clientIpKey(request)}`);
  if (!limit.success) {
    return apiRateLimited('Too many tries. Please wait a moment.', retryAfterSeconds(limit));
  }
  const parsed = directPaymentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiBadRequest(parsed.error.issues[0]?.message ?? 'Invalid payment', parsed.error.issues);
  }
  const { recipient_id, entity_type, entity_id, way_id, amount, currency, name, note } =
    parsed.data;

  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const result = await reportDirectPayment(
      supabase as unknown as SupabaseClient,
      {
        to:
          entity_type && entity_id
            ? { entityType: entity_type, entityId: entity_id }
            : { userId: recipient_id as string },
        wayId: way_id,
        payerId: user?.id ?? null,
        amount: amount && currency ? { value: amount, currency } : undefined,
        name,
        note,
        cookies: request.headers.get('cookie'),
      },
      async (kind, id) => (await rateLimitPaymentClaim(kind, id)).success
    );
    return apiSuccess(result, { status: 201, cache: 'NONE' });
  } catch (error) {
    if (error instanceof DirectPaymentError) {
      return apiError(error.message, 'DIRECT_PAYMENT', error.status);
    }
    logger.error('Direct payment failed', { error: String(error) }, 'Payments');
    return apiInternalError('Could not record that. Try again.');
  }
}
