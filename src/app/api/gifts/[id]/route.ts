/** POST /api/gifts/:id — ask for it, step back, choose who gets it, take it back, say thank you. */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { refuse } from '@/lib/act-result';
import { createAdminClient } from '@/lib/supabase/admin';
import { giftStepSchema } from '@/config/gifts';
import { stepGift } from '@/domain/gifts/service';

export const POST = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async id => {
    const step = giftStepSchema.safeParse(await request.json().catch(() => null));
    if (!step.success) {
      return refuse(400, 'That is too long, or empty.');
    }
    return stepGift(createAdminClient(), { id, userId: request.user.id, step: step.data });
  })
);
