/**
 * Fund together or not at all, as the owner runs it.
 *
 * POST   /api/projects/[id]/together — start: {target, closes_at}
 * DELETE /api/projects/[id]/together — call it off; nobody pays
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import { togetherStartSchema } from '@/config/together';
import { startTogether, stopTogether } from '@/domain/together/service';
import { rateLimitedAnswer, type ProjectRouteContext } from './respond';

export const POST = withAuth((request: AuthenticatedRequest, context: ProjectRouteContext) =>
  rateLimitedAnswer(request, context, async projectId => {
    const input = togetherStartSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return { ok: false, status: 400, message: 'Enter an amount and a day.' };
    }
    return startTogether(createAdminClient(), {
      projectId,
      userId: request.user.id,
      target: input.data.target,
      closesAt: input.data.closes_at,
    });
  })
);

export const DELETE = withAuth((request: AuthenticatedRequest, context: ProjectRouteContext) =>
  rateLimitedAnswer(request, context, projectId =>
    stopTogether(createAdminClient(), { projectId, userId: request.user.id })
  )
);
