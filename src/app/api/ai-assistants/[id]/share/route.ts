/**
 * /api/ai-assistants/[id]/share: a bot's invite link and the people who took it.
 *
 * GET     the link and the people (the bot's owner).
 * POST    make the link, replace it, or stop new people (the bot's owner).
 * DELETE  take a person off the bot: ?user=<id> for the owner, nothing for
 *         a person leaving a bot shared with them.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { getValidationError, validateUUID } from '@/lib/api/validation';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { changeLink, endShare, sharingOf } from '@/services/companions/shares';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const changeSchema = z.object({ change: z.enum(['make', 'renew', 'stop']) });

const admin = () => createAdminClient() as unknown as AnySupabaseClient;

export const GET = withAuth(async (req: AuthenticatedRequest, context: RouteContext) => {
  try {
    const { id } = await context.params;
    const bad = getValidationError(validateUUID(id, 'bot ID'));
    if (bad) {
      return bad;
    }
    const sharing = await sharingOf(admin(), req.user.id, id);
    return sharing ? apiSuccess(sharing) : apiNotFound('Bot not found');
  } catch (error) {
    return handleApiError(error);
  }
});

export const POST = withAuth(async (req: AuthenticatedRequest, context: RouteContext) => {
  try {
    const { id } = await context.params;
    const bad = getValidationError(validateUUID(id, 'bot ID'));
    if (bad) {
      return bad;
    }
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = changeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('That is not a change to the link', parsed.error.issues);
    }
    const sharing = await changeLink(admin(), req.user.id, id, parsed.data.change);
    return sharing ? apiSuccess(sharing) : apiNotFound('Bot not found');
  } catch (error) {
    return handleApiError(error);
  }
});

export const DELETE = withAuth(async (req: AuthenticatedRequest, context: RouteContext) => {
  try {
    const { id } = await context.params;
    const person = new URL(req.url).searchParams.get('user') ?? req.user.id;
    const bad =
      getValidationError(validateUUID(id, 'bot ID')) ??
      getValidationError(validateUUID(person, 'person ID'));
    if (bad) {
      return bad;
    }
    if (!(await endShare(admin(), req.user.id, id, person))) {
      return apiNotFound('Bot not found');
    }
    // The owner gets the list back; a person who left has nothing to read.
    return apiSuccess(person === req.user.id ? {} : await sharingOf(admin(), req.user.id, id));
  } catch (error) {
    return handleApiError(error);
  }
});
