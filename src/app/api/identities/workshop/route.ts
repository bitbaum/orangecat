/**
 * GET/POST /api/identities/workshop — find or open the caller's Workshop: the private
 * room where all their names speak (domain/identities/workshop.ts). Made the
 * first time, brought up to date with the circle every time. 409 for a
 * person with one name.
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiConflict,
  apiRateLimited,
  apiSuccess,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { getAdminClient } from '@/lib/supabase/admin';
import { sessionMethods } from '@/lib/auth/session-methods';
import { findWorkshop, openWorkshop, type Workshop } from '@/domain/identities/workshop';

export const dynamic = 'force-dynamic';

function present(workshop: Workshop, viewerId: string) {
  return {
    conversationId: workshop.conversationId,
    members: workshop.members.map(m => ({
      id: m.id,
      name: m.name,
      username: m.username,
      avatarUrl: m.avatarUrl,
      isCurrent: m.id === viewerId,
    })),
  };
}

/** GET — the caller's Workshop if they have one; null otherwise. Makes nothing. */
export const GET = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const caller = { userId: req.user.id, sessionMethods: await sessionMethods(req.supabase) };
    const workshop = await findWorkshop(getAdminClient(), caller);
    return apiSuccess({ workshop: workshop ? present(workshop, req.user.id) : null });
  } catch (error) {
    return handleApiError(error);
  }
});

export const POST = withAuth(async (req: AuthenticatedRequest) => {
  try {
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const caller = { userId: req.user.id, sessionMethods: await sessionMethods(req.supabase) };
    const workshop = await openWorkshop(getAdminClient(), caller);
    if (!workshop) {
      return apiConflict('The Workshop is for a person with more than one name. Add a name first.');
    }
    return apiSuccess(present(workshop, req.user.id));
  } catch (error) {
    return handleApiError(error);
  }
});
