/**
 * A project and the place its facts are kept, for the owner.
 *
 * GET  /api/projects/[id]/source — when the page was last confirmed against it
 * POST /api/projects/[id]/source — read it and propose text; saves nothing on the page
 * PUT  /api/projects/[id]/source — save the texts the owner accepted, and confirm
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiRateLimited } from '@/lib/api/standardResponse';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { rateLimitAction, retryAfterSeconds } from '@/lib/rate-limit';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { sourceCheckSchema, sourceConfirmSchema } from '@/config/project-source';
import { checkSource, confirmSource, viewSource } from '@/domain/projects/source';

const callerOf = (request: AuthenticatedRequest, projectId: string) => ({
  supabase: request.supabase as unknown as AnySupabaseClient,
  userId: request.user.id,
  projectId,
});

export const GET = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, id => viewSource(callerOf(request, id)))
);

export const POST = withAuth(async (request: AuthenticatedRequest, context: IdRouteContext) => {
  const limit = await rateLimitAction('SOURCE_CHECK', request.user.id);
  if (!limit.success) {
    return apiRateLimited(
      'You have compared many times in the last hour. Try again later.',
      retryAfterSeconds(limit)
    );
  }
  return rateLimitedAnswer(request, context, async id => {
    const input = sourceCheckSchema.safeParse(await request.json().catch(() => ({})));
    return checkSource(callerOf(request, id), input.success ? input.data : {});
  });
});

export const PUT = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async id => {
    const input = sourceConfirmSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return { ok: false, status: 400, message: 'Nothing was saved. Compare once more.' };
    }
    return confirmSource(callerOf(request, id), input.data);
  })
);
