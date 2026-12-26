/** POST /api/deals/:id/problem — one side says a deal went wrong: {story} */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { refuse } from '@/lib/act-result';
import { createAdminClient } from '@/lib/supabase/admin';
import { dealProblemOpenSchema } from '@/config/deal-problems';
import { openDealProblem } from '@/domain/deal-problems/service';

export const POST = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async dealId => {
    const input = dealProblemOpenSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return refuse(400, 'Say in a sentence or two what went wrong.');
    }
    return openDealProblem(createAdminClient(), {
      dealId,
      userId: request.user.id,
      story: input.data.story,
    });
  })
);
