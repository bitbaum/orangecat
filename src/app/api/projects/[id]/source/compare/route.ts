/**
 * POST /api/projects/[id]/source/compare — the owner pressed "Update from
 * source": read it and propose text. Saves nothing on the page.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiRateLimited } from '@/lib/api/standardResponse';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import { rateLimitAction, retryAfterSeconds } from '@/lib/rate-limit';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { sourceCheckSchema } from '@/config/project-source';
import { checkSource } from '@/domain/projects/source-compare';

export const POST = withAuth(async (request: AuthenticatedRequest, context: IdRouteContext) => {
  const limit = await rateLimitAction('SOURCE_CHECK', request.user.id);
  if (!limit.success) {
    return apiRateLimited(
      'You have compared many times in the last hour. Try again later.',
      retryAfterSeconds(limit)
    );
  }
  return rateLimitedAnswer(request, context, async projectId => {
    const input = sourceCheckSchema.safeParse(await request.json().catch(() => ({})));
    return checkSource(
      {
        supabase: request.supabase as unknown as AnySupabaseClient,
        userId: request.user.id,
        projectId,
      },
      input.success ? input.data : {}
    );
  });
});
