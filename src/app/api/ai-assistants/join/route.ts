/**
 * /api/ai-assistants/join: an invitation to somebody's bot.
 *
 * GET   ?code=  what the link leads to: the bot's name, its job, its owner.
 * POST  { code } take it: the bot is on the caller's list from then on.
 *
 * A code that is wrong, replaced or stopped reads the same in both: not found.
 */
import { z } from 'zod';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  apiBadRequest,
  apiNotFound,
  apiRateLimited,
  apiSuccess,
  apiValidationError,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { readInvitation, takeInvitation } from '@/services/companions/shares';

const codeSchema = z.object({ code: z.string().min(40).max(160) });
const GONE = 'This invitation no longer works';

const admin = () => createAdminClient() as unknown as AnySupabaseClient;

export const GET = withAuth(async (req: AuthenticatedRequest) => {
  try {
    // Guessing codes is slowed down like any write.
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = codeSchema.safeParse({ code: new URL(req.url).searchParams.get('code') });
    const invitation = parsed.success
      ? await readInvitation(admin(), req.user.id, parsed.data.code)
      : null;
    return invitation ? apiSuccess(invitation) : apiNotFound(GONE);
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
    const parsed = codeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('That is not an invitation', parsed.error.issues);
    }
    const joined = await takeInvitation(admin(), req.user.id, parsed.data.code);
    if (joined.ok) {
      return apiSuccess({ id: joined.id });
    }
    return joined.reason === 'full'
      ? apiBadRequest('This bot is shared with as many people as it can be')
      : apiNotFound(GONE);
  } catch (error) {
    return handleApiError(error);
  }
});
