/**
 * POST /api/event-payouts/[id]/outcome { arrived: boolean }
 * A crew fee or refund got no answer from the wallet, so it is neither sent
 * nor failed. The organizer looks in their wallet and says which; nothing is
 * sent from here. See domain/events/payoutOutcome.
 */
import { NextRequest } from 'next/server';
import { apiError, apiRateLimited } from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAuthenticatedUserId } from '@/lib/api/authHelpers';
import { createServerClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { settleUnconfirmedPayout } from '@/domain/events/payoutOutcome';
import { payoutResponse } from '@/lib/api/eventPayoutResponse';
import type { AnySupabaseClient } from '@/lib/supabase/types';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return apiError('Sign in to settle a payment', 'UNAUTHORIZED', 401);
  }
  const rl = await rateLimitWriteAsync(userId);
  if (!rl.success) {
    return apiRateLimited('Too many requests at once — wait a moment.', retryAfterSeconds(rl));
  }
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.arrived !== 'boolean') {
    return apiError('Say whether the payment arrived', 'VALIDATION', 400);
  }
  const supabase = (await createServerClient()) as unknown as AnySupabaseClient;
  return payoutResponse(
    () =>
      settleUnconfirmedPayout(
        { supabase, admin: getAdminClient() as unknown as AnySupabaseClient, organizerId: userId },
        { payoutId: id, arrived: body.arrived as boolean }
      ),
    'payment'
  );
}
