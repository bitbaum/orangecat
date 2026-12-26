/**
 * POST /api/savings/:id — join, leave, start, stop, "I paid", "I received it".
 * The steps: savingsStepSchema. Who may take which: domain/savings/service.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { refuse } from '@/lib/act-result';
import { createAdminClient } from '@/lib/supabase/admin';
import { savingsStepSchema } from '@/config/savings';
import { stepSavings } from '@/domain/savings/service';

export const POST = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async id => {
    const step = savingsStepSchema.safeParse(await request.json().catch(() => null));
    if (!step.success) {
      return refuse(400, 'That did not work. Reload the page and try again.');
    }
    return stepSavings(createAdminClient(), { id, userId: request.user.id, step: step.data });
  })
);
