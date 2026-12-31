/**
 * POST /api/orders/[id]/sent — the seller marks a paid order as sent.
 * Moves no money; the buyer is told in the bell.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { markOrderSent } from '@/domain/commerce/order-sent';

export const POST = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, id =>
    markOrderSent(createAdminClient() as unknown as AnySupabaseClient, request.user.id, id)
  )
);
