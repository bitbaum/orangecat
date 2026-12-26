/**
 * POST /api/deal-problems/:id — the next step on a deal that went wrong.
 * Which steps there are: dealProblemStepSchema. Who may take which: stepsFor().
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { refuse } from '@/lib/act-result';
import { createAdminClient } from '@/lib/supabase/admin';
import { dealProblemStepSchema } from '@/config/deal-problems';
import { stepDealProblem } from '@/domain/deal-problems/service';

export const POST = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async id => {
    const step = dealProblemStepSchema.safeParse(await request.json().catch(() => null));
    if (!step.success) {
      return refuse(400, 'Write at least a sentence.');
    }
    return stepDealProblem(createAdminClient(), { id, userId: request.user.id, step: step.data });
  })
);
