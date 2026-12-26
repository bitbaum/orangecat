/**
 * A promise to pay once enough people are in.
 *
 * PUT    /api/projects/[id]/together/promise — "I'm in", or another sum: {amount}
 * DELETE /api/projects/[id]/together/promise — step back; with ?promise=<id> the
 *        owner takes somebody out
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { validateUUID } from '@/lib/api/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import { togetherPromiseSchema } from '@/config/together';
import { joinTogether, leaveTogether } from '@/domain/together/service';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';

export const PUT = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async projectId => {
    const input = togetherPromiseSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return { ok: false, status: 400, message: 'Enter how much you would give.' };
    }
    return joinTogether(createAdminClient(), {
      projectId,
      userId: request.user.id,
      amount: input.data.amount,
    });
  })
);

export const DELETE = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async projectId => {
    const promiseId = new URL(request.url).searchParams.get('promise');
    if (promiseId && !validateUUID(promiseId, 'promise').valid) {
      return { ok: false, status: 404, message: 'Promise not found' };
    }
    return leaveTogether(createAdminClient(), { projectId, userId: request.user.id, promiseId });
  })
);
