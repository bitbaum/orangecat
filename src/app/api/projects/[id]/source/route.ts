/**
 * A project and the place its facts are kept, for the owner.
 *
 * GET /api/projects/[id]/source — when the page was last confirmed against it.
 *     Once a day this also reads the source again and keeps its fingerprint,
 *     so a change shows without anybody asking. No model is asked for that.
 * PUT /api/projects/[id]/source — save the texts the owner accepted, and confirm
 *
 * Reading the source is POST /api/projects/[id]/source/compare.
 */

import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { rateLimitedAnswer, type IdRouteContext } from '@/lib/api/rateLimitedAnswer';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { sourceConfirmSchema } from '@/config/project-source';
import { confirmSource } from '@/domain/projects/source';
import { viewSourceOnOpen } from '@/domain/projects/source-reread';

const callerOf = (request: AuthenticatedRequest, projectId: string) => ({
  supabase: request.supabase as unknown as AnySupabaseClient,
  userId: request.user.id,
  projectId,
});

export const GET = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, id => viewSourceOnOpen(callerOf(request, id)))
);

export const PUT = withAuth((request: AuthenticatedRequest, context: IdRouteContext) =>
  rateLimitedAnswer(request, context, async id => {
    const input = sourceConfirmSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return { ok: false, status: 400, message: 'Nothing was saved. Compare once more.' };
    }
    return confirmSource(callerOf(request, id), input.data);
  })
);
