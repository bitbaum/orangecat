/**
 * /api/connections/[id]: one of the person's connections.
 *
 * PATCH   switch one of its tools on (asked each time) or off.
 * DELETE  remove it, with its token.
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
import { listConnections, removeConnection, setToolMode } from '@/services/connections/store';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const modeSchema = z.object({
  tool: z.string().min(1).max(80),
  mode: z.enum(['ask', 'off', 'auto']),
});

const admin = () => createAdminClient() as unknown as AnySupabaseClient;

export const PATCH = withAuth(async (req: AuthenticatedRequest, context: RouteContext) => {
  try {
    const { id } = await context.params;
    const bad = getValidationError(validateUUID(id, 'connection ID'));
    if (bad) {
      return bad;
    }
    const rl = await rateLimitWriteAsync(req.user.id);
    if (!rl.success) {
      return apiRateLimited('Too many requests. Please slow down.', retryAfterSeconds(rl));
    }
    const parsed = modeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('That is not a switch', parsed.error.issues);
    }
    const changed = await setToolMode(admin(), req.user.id, id, parsed.data.tool, parsed.data.mode);
    if (!changed) {
      // Also the answer for "on its own" on a tool that does not say it only reads.
      return apiNotFound('No such connection or tool, or that tool cannot run on its own');
    }
    return apiSuccess({ connections: await listConnections(admin(), req.user.id) });
  } catch (error) {
    return handleApiError(error);
  }
});

export const DELETE = withAuth(async (req: AuthenticatedRequest, context: RouteContext) => {
  try {
    const { id } = await context.params;
    const bad = getValidationError(validateUUID(id, 'connection ID'));
    if (bad) {
      return bad;
    }
    await removeConnection(admin(), req.user.id, id);
    return apiSuccess({ connections: await listConnections(admin(), req.user.id) });
  } catch (error) {
    return handleApiError(error);
  }
});
